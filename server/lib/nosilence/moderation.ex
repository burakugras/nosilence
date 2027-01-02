# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Moderation do
  @moduledoc """
  Bans, timeouts and the moderation log (ADR 0034).

  The same rule as removing someone (ADR 0012): moderators act on members,
  the owner on everyone else. A ban removes the member, keeps them from
  joining again with an invite and can delete what they wrote in the last
  hour, day or week. A timeout leaves them reading only: no messages,
  reactions or voice until it ends. Every action, and every removal, goes to
  a log the moderators and the owner see, kept for 90 days.

  A ban is tied to the account; a new account can still join.
  """

  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.Communities
  alias Nosilence.Communities.Membership
  alias Nosilence.Events
  alias Nosilence.Messaging.Message
  alias Nosilence.Moderation.{Action, Ban, KeptTimeout}
  alias Nosilence.Repo

  @log_days 90
  @max_reason 300

  # What a ban may delete with it.
  @delete_windows %{"1h" => 3600, "24h" => 86_400, "7d" => 7 * 86_400}

  # Timeouts on offer: 60 s, 5 and 10 minutes, an hour, a day, a week.
  @timeouts [60, 300, 600, 3600, 86_400, 7 * 86_400]

  def timeouts, do: @timeouts
  def log_days, do: @log_days

  @doc """
  Bans a member, or someone who was here and left (ADR 0213): leaving first
  is no way round it. `params`: `reason` (optional), `delete_messages` ("1h",
  "24h", "7d" or none). Returns the voice rooms to remove them from.
  """
  def ban(%User{} = actor, community_id, user_id, params \\ %{}) do
    with {:ok, _} <- to_ban(actor, community_id, user_id),
         {:ok, reason} <- reason(params),
         {:ok, window} <- delete_window(params["delete_messages"]),
         {:ok, target, deleted} <- ban_now(actor, community_id, user_id, reason, window) do
      cid = target.community_id
      if target.id, do: Events.broadcast(cid, "member_removed", %{user_id: target.user_id})

      if deleted.deleted != [],
        do: Events.broadcast(cid, "messages_deleted", %{ids: Enum.map(deleted.deleted, & &1.id)})

      Nosilence.Messaging.announce_removed(cid, %{deleted: [], emptied: deleted.emptied})

      if target.id do
        Nosilence.Messaging.leave_groups(cid, target.user_id)
        # What follows goes with a new key they never get (ADR 0030).
        Nosilence.GroupKeys.rotation_needed({:community, cid})
      end

      {:ok, %{voice_rooms: Communities.voice_room_ids(cid)}}
    end
  end

  # The membership the ban ends; one without an id for someone who left.
  defp to_ban(actor, community_id, user_id) do
    with {:error, :not_found} <- Communities.act_on(actor, community_id, user_id, :ban_member),
         {:ok, %{community_id: cid}} <- Communities.authorize(actor, community_id, :ban_member),
         {:ok, user_id} <- cast(user_id),
         true <- not banned?(cid, user_id) || {:error, :already_banned},
         true <- was_here?(cid, user_id) do
      {:ok, %Membership{community_id: cid, user_id: user_id, role: "member"}}
    else
      false -> {:error, :not_found}
      answer -> answer
    end
  end

  # Left something here, was reported, or is in the log: nobody is banned by a
  # guess.
  defp was_here?(community_id, user_id) do
    Repo.exists?(
      from m in Message,
        join: ch in assoc(m, :channel),
        where: ch.community_id == ^community_id and m.author_id == ^user_id
    ) or
      Repo.exists?(
        from a in Action, where: a.community_id == ^community_id and a.target_id == ^user_id
      ) or
      Repo.exists?(
        from r in Nosilence.Reports.Report,
          where: r.community_id == ^community_id and r.target_id == ^user_id
      )
  end

  defp ban_now(actor, community_id, user_id, reason, window) do
    Communities.in_turn(community_id, fn ->
      # Asked again: they may have left, or have become the owner, just now.
      with {:ok, target} <- to_ban(actor, community_id, user_id),
           :ok <- if(target.id, do: Communities.take_out(target), else: :ok) do
        cid = target.community_id

        Repo.insert!(%Ban{
          community_id: cid,
          user_id: target.user_id,
          banned_by_id: actor.id,
          reason: reason
        })

        Communities.stop_links_of(cid, target.user_id)
        deleted = delete_recent(cid, target.user_id, window)

        record(cid, actor, target.user_id, "ban", reason, %{
          "deleted_messages" => length(deleted.deleted) + length(deleted.emptied)
        })

        {:ok, target, deleted}
      end
    end)
  end

  @doc "Lets a banned person join again (with a new invite)."
  def unban(%User{} = actor, community_id, user_id) do
    with {:ok, membership} <- Communities.authorize(actor, community_id, :ban_member),
         {:ok, user_id} <- cast(user_id),
         %Ban{} = ban <-
           Repo.get_by(Ban, community_id: membership.community_id, user_id: user_id),
         :ok <- Repo.remove(ban) do
      record(membership.community_id, actor, user_id, "unban", nil, %{})
      :ok
    else
      nil -> {:error, :not_found}
      error -> error
    end
  end

  @doc "The community's bans, newest first, for moderators and the owner."
  def list_bans(%User{} = actor, community_id) do
    with {:ok, membership} <- Communities.authorize(actor, community_id, :ban_member) do
      {:ok,
       Repo.all(
         from b in Ban,
           join: u in assoc(b, :user),
           left_join: by in assoc(b, :banned_by),
           where: b.community_id == ^membership.community_id,
           order_by: [desc: b.inserted_at],
           select: %{
             user: %{id: u.id, display_name: u.display_name, username: u.username},
             banned_by: by.display_name,
             reason: b.reason,
             banned_at: b.inserted_at
           }
       )}
    end
  end

  def banned?(community_id, user_id),
    do:
      Repo.exists?(
        from b in Ban, where: b.community_id == ^community_id and b.user_id == ^user_id
      )

  @doc """
  Times a member out for `seconds` (one of `timeouts/0`), or ends a timeout
  (`0`). Returns the membership and the voice rooms to remove them from.
  """
  def timeout(%User{} = actor, community_id, user_id, seconds, params \\ %{}) do
    with {:ok, _} <- Communities.act_on(actor, community_id, user_id, :timeout_member),
         {:ok, seconds} <- timeout_length(seconds),
         {:ok, reason} <- reason(params),
         until = if(seconds > 0, do: DateTime.add(DateTime.utc_now(:second), seconds)),
         {:ok, target} <- time_out_now(actor, community_id, user_id, until) do
      if until,
        do:
          record(target.community_id, actor, target.user_id, "timeout", reason, %{
            "until" => DateTime.to_iso8601(until)
          }),
        else: record(target.community_id, actor, target.user_id, "end_timeout", nil, %{})

      Events.broadcast(target.community_id, "member_updated", %{
        user_id: target.user_id,
        role: target.role,
        timed_out_until: until
      })

      {:ok, %{membership: target, voice_rooms: Communities.voice_room_ids(target.community_id)}}
    end
  end

  defp time_out_now(actor, community_id, user_id, until) do
    Communities.in_turn(community_id, fn ->
      with {:ok, target} <- Communities.act_on(actor, community_id, user_id, :timeout_member),
           do: {:ok, target |> Ecto.Changeset.change(timed_out_until: until) |> Repo.update!()}
    end)
  end

  @doc "True while the membership's timeout lasts."
  def timed_out?(%Membership{timed_out_until: nil}), do: false

  def timed_out?(%Membership{timed_out_until: until}),
    do: DateTime.compare(until, DateTime.utc_now()) == :gt

  @doc """
  A timeout outlasts leaving (ADR 0205): it is put aside when someone goes,
  however they go, and `take_timeout/2` gives it back when they come again.
  """
  def keep_timeout(%Membership{} = m) do
    if timed_out?(m) do
      Repo.insert!(
        %KeptTimeout{community_id: m.community_id, user_id: m.user_id, until: m.timed_out_until},
        on_conflict: {:replace, [:until]},
        conflict_target: [:community_id, :user_id]
      )
    end

    :ok
  end

  @doc "Until when someone who comes back is still timed out, or nil."
  def take_timeout(community_id, user_id) do
    {_, kept} =
      Repo.delete_all(
        from k in KeptTimeout,
          where: k.community_id == ^community_id and k.user_id == ^user_id,
          select: k.until
      )

    Enum.find(kept, &(DateTime.compare(&1, DateTime.utc_now()) == :gt))
  end

  @doc "Timeouts put aside that are over go (Nosilence.Retention)."
  def delete_old_timeouts do
    {count, _} = Repo.delete_all(from k in KeptTimeout, where: k.until < ^DateTime.utc_now())
    count
  end

  @doc "The log, newest first, for moderators and the owner."
  def list_log(%User{} = actor, community_id) do
    with {:ok, membership} <- Communities.authorize(actor, community_id, :view_moderation_log) do
      {:ok,
       Repo.all(
         from a in Action,
           left_join: actor in assoc(a, :actor),
           left_join: target in assoc(a, :target),
           where: a.community_id == ^membership.community_id,
           order_by: [desc: a.inserted_at],
           limit: 200,
           select: %{
             id: a.id,
             action: a.action,
             actor: actor.display_name,
             target: %{
               id: target.id,
               display_name: target.display_name,
               username: target.username
             },
             reason: a.reason,
             details: a.details,
             at: a.inserted_at
           }
       )}
    end
  end

  @doc "Adds a line to a community's log (also for removals, ADR 0012)."
  def record(community_id, %User{id: actor_id}, target_id, action, reason, details)
      when action in [
             "remove",
             "ban",
             "unban",
             "timeout",
             "end_timeout",
             "resolve_report",
             "slow_mode",
             "word_filter",
             "webhook"
           ] do
    Repo.insert!(%Action{
      community_id: community_id,
      actor_id: actor_id,
      target_id: target_id,
      action: action,
      reason: reason,
      details: details
    })

    changed(community_id)
  end

  @doc """
  What moderators see in the community's settings changed (the log, bans,
  invites, webhooks): their apps load what they show again (ADR 0215). Only
  they are told, and only that something changed.
  """
  def changed(community_id) do
    for user_id <- Communities.moderators(community_id),
        do: Events.to_user(user_id, "moderation_changed", %{community_id: community_id})

    :ok
  end

  @doc "Log lines older than 90 days go (Nosilence.Retention)."
  def delete_old_log(days \\ @log_days) do
    cutoff = DateTime.add(DateTime.utc_now(), -days * 86_400)
    {count, _} = Repo.delete_all(from a in Action, where: a.inserted_at < ^cutoff)
    count
  end

  @doc "What the log holds about the user, as actor or target, for their data export."
  def log_about(%User{id: id}) do
    Repo.all(
      from a in Action,
        join: c in assoc(a, :community),
        where: a.actor_id == ^id or a.target_id == ^id,
        order_by: a.inserted_at,
        select: %{
          community: c.name,
          action: a.action,
          by_you: a.actor_id == ^id,
          reason: a.reason,
          at: a.inserted_at
        }
    )
  end

  # The target's messages in the community from the last `window` seconds,
  # with their files (`Messaging.remove_messages/1`: threads others replied in
  # keep an emptied first message).
  defp delete_recent(_community_id, _user_id, nil), do: %{deleted: [], emptied: []}

  defp delete_recent(community_id, user_id, window) do
    since = DateTime.add(DateTime.utc_now(), -window)

    ids =
      Repo.all(
        from m in Message,
          join: ch in assoc(m, :channel),
          where:
            ch.community_id == ^community_id and m.author_id == ^user_id and
              m.inserted_at >= ^since,
          select: m.id
      )

    Nosilence.Messaging.remove_messages(ids)
  end

  defp delete_window(nil), do: {:ok, nil}
  defp delete_window("none"), do: {:ok, nil}

  defp delete_window(key) do
    case Map.fetch(@delete_windows, key) do
      {:ok, seconds} -> {:ok, seconds}
      :error -> {:error, {:invalid, "delete_messages"}}
    end
  end

  defp timeout_length(0), do: {:ok, 0}
  defp timeout_length(s) when s in @timeouts, do: {:ok, s}
  defp timeout_length(_), do: {:error, {:invalid, "seconds"}}

  defp reason(params) do
    with :error <- Nosilence.Words.optional(params["reason"], @max_reason),
         do: {:error, {:invalid, "reason"}}
  end

  defp cast(id) do
    case Ecto.UUID.cast(id) do
      {:ok, id} -> {:ok, id}
      :error -> {:error, :not_found}
    end
  end
end
