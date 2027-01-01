# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Reports do
  @moduledoc """
  Reports (ADR 0053): a member tells the community's moderators about a
  message or a member, with a category and an optional note.

  A message report keeps the message as stored, still sealed with the
  community's key, so the moderators' apps can open what was reported even
  after it is edited or deleted; the server cannot. The reporter is shown to
  the moderators and the owner only. Each person has one open report per
  message or member; closing one closes every open report about the same
  thing, notes how in the moderation log and tells the reporters it was
  reviewed. Closed reports go after 90 days, like the log.

  The word filter (ADR 0053, part 2) reports too: a member's app that hides a
  message for a listed word reports it with the category `word_filter`. One
  such report per message is kept, whoever's app was first.
  """

  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.Communities
  alias Nosilence.Communities.Membership
  alias Nosilence.Events
  alias Nosilence.Messaging
  alias Nosilence.Messaging.Message
  alias Nosilence.Moderation
  alias Nosilence.Reports.Report
  alias Nosilence.Repo

  @categories ~w(spam harassment hate sexual violence other)
  @resolutions ~w(dismissed deleted timed_out banned)
  @max_note 300
  @keep_days 90

  def categories, do: @categories

  @doc """
  Reports a message (`"message_id"`) or a member (`"user_id"`) in the
  community. `params` also has `"category"` and may have `"note"`.
  """
  def create(%User{} = reporter, community_id, params) do
    with {:ok, category} <- category(params["category"], params),
         :ok <- allowed(reporter, community_id, category),
         {:ok, membership} <- Communities.authorize(reporter, community_id, :view),
         {:ok, note} <- note(params["note"]),
         {:ok, fields} <- subject(reporter, membership.community_id, params),
         :ok <- somebody_to_look(membership.community_id, fields.target_id) do
      %Report{
        community_id: membership.community_id,
        reporter_id: reporter.id,
        category: category,
        note: note
      }
      |> struct(fields)
      |> Repo.insert()
      |> case do
        {:ok, report} ->
          tell_moderators(report.community_id, true, report.target_id)
          {:ok, report}

        {:error, %Ecto.Changeset{}} ->
          {:error, :already_reported}
      end
    end
  rescue
    Ecto.ConstraintError -> {:error, :already_reported}
  end

  @doc "The community's reports (`status` \"open\" or \"closed\"), newest first, for moderators."
  def list(%User{} = actor, community_id, status \\ "open") do
    with {:ok, membership} <- Communities.authorize(actor, community_id, :review_reports),
         :ok <- valid_status(status) do
      reports =
        Repo.all(
          from r in Report,
            left_join: reporter in assoc(r, :reporter),
            left_join: target in assoc(r, :target),
            left_join: by in assoc(r, :resolved_by),
            left_join: m in Message,
            on: m.id == r.message_id and is_nil(m.deleted_at),
            where: r.community_id == ^membership.community_id and r.status == ^status,
            where: is_nil(r.target_id) or r.target_id != ^actor.id,
            order_by: [desc: r.inserted_at],
            limit: 200,
            select: {r, reporter, target, by, m.id, m.thread_id}
        )

      {:ok, Enum.map(reports, &to_payload/1)}
    end
  end

  @doc "How many reports wait in the community, for its moderators."
  def open_count(%User{} = actor, community_id) do
    with {:ok, membership} <- Communities.authorize(actor, community_id, :review_reports),
         do: {:ok, count_open(membership.community_id, actor.id)}
  end

  @doc """
  Closes a report, and every other open one about the same message or
  member. `"resolution"`: `dismissed`, `deleted` (the message is deleted
  here), `timed_out` or `banned` (the app has done that already, through the
  moderation endpoints, with its own reason and length).
  """
  def resolve(%User{} = actor, community_id, report_id, params) do
    # Two who close it together: the second finds it closed.
    {:ok, result} =
      Repo.settled(fn ->
        Communities.in_turn(community_id, fn ->
          resolve_now(actor, community_id, report_id, params)
        end)
      end)

    result
  end

  defp resolve_now(actor, community_id, report_id, params) do
    # Handling asks for more than looking: not while timed out (ADR 0205).
    with {:ok, membership} <- Communities.authorize(actor, community_id, :delete_any_message),
         {:ok, report} <- get_open(membership.community_id, report_id, actor),
         {:ok, resolution} <- resolution(params["resolution"]),
         # Found first: deleting the message clears the reports' link to it.
         ids = Repo.all(from r in same_subject(report), select: r.id),
         :ok <- carry_out(actor, report, resolution) do
      now = DateTime.utc_now()

      {_, closed} =
        Repo.update_all(
          from(r in Report, where: r.id in ^ids and r.status == "open", select: r),
          set: [
            status: "closed",
            resolution: resolution,
            resolved_by_id: actor.id,
            resolved_at: now
          ]
        )

      Moderation.record(report.community_id, actor, report.target_id, "resolve_report", nil, %{
        "resolution" => resolution,
        "category" => report.category,
        "kind" => report.kind,
        "reports" => length(closed)
      })

      tell_moderators(report.community_id, false, report.target_id)
      reviewed = %{community_id: report.community_id, community_name: name(report.community_id)}

      for reporter <- closed |> Enum.map(& &1.reporter_id) |> Enum.uniq(),
          reporter,
          do: Events.to_user(reporter, "report_reviewed", reviewed)

      {:ok, length(closed)}
    end
  end

  @doc "Closed reports older than 90 days go (Nosilence.Retention)."
  def delete_old(days \\ @keep_days) do
    cutoff = DateTime.add(DateTime.utc_now(), -days * 86_400)

    {count, _} =
      Repo.delete_all(from r in Report, where: r.status == "closed" and r.resolved_at < ^cutoff)

    count
  end

  @doc "The reports the user made, for their data export (not the sealed copies)."
  def made_by(%User{id: id}) do
    Repo.all(
      from r in Report,
        join: c in assoc(r, :community),
        where: r.reporter_id == ^id,
        order_by: r.inserted_at,
        select: %{
          community: c.name,
          kind: r.kind,
          category: r.category,
          note: r.note,
          status: r.status,
          at: r.inserted_at
        }
    )
  end

  # What is reported: a message in this community that the reporter did not
  # write, or a member other than the reporter.
  defp subject(reporter, community_id, %{"message_id" => message_id})
       when is_binary(message_id) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %Message{} = m <-
           Repo.one(
             from m in Message,
               join: ch in assoc(m, :channel),
               where: m.id == ^id and is_nil(m.deleted_at) and ch.community_id == ^community_id
           ) do
      if m.author_id == reporter.id,
        do: {:error, {:invalid, "message_id"}},
        else:
          {:ok,
           %{
             kind: "message",
             message_id: m.id,
             channel_id: m.channel_id,
             target_id: m.author_id,
             content: m.content,
             key_version: m.key_version,
             message_at: m.inserted_at
           }}
    else
      _ -> {:error, :not_found}
    end
  end

  defp subject(reporter, community_id, %{"user_id" => user_id}) when is_binary(user_id) do
    with {:ok, id} <- Ecto.UUID.cast(user_id),
         true <- id != reporter.id || {:error, {:invalid, "user_id"}},
         %Membership{} <- Repo.get_by(Membership, community_id: community_id, user_id: id) do
      {:ok, %{kind: "member", target_id: id}}
    else
      {:error, _} = error -> error
      _ -> {:error, :not_found}
    end
  end

  defp subject(_reporter, _community_id, _params), do: {:error, {:invalid, "message_id"}}

  # Someone besides the one it is about has to be there to look at it.
  defp somebody_to_look(community_id, target_id) do
    if Enum.any?(reviewers(community_id), &(&1 != target_id)),
      do: :ok,
      else: {:error, :nobody_to_review}
  end

  # Nobody handles, or sees, a report about themselves (ADR 0205): it says who
  # made it.
  defp get_open(community_id, report_id, actor) do
    with {:ok, id} <- Ecto.UUID.cast(report_id),
         %Report{target_id: about} = report when about != actor.id <-
           Repo.get_by(Report, id: id, community_id: community_id, status: "open") do
      {:ok, report}
    else
      _ -> {:error, :not_found}
    end
  end

  # The open reports about the same thing: the same message, or the same
  # member; a ban or a timeout also settles every report about that person.
  defp same_subject(%Report{} = r) do
    base = from x in Report, where: x.community_id == ^r.community_id and x.status == "open"

    case r do
      %Report{kind: "message", message_id: mid} when not is_nil(mid) ->
        from x in base, where: x.id == ^r.id or x.message_id == ^mid

      %Report{kind: "member", target_id: tid} when not is_nil(tid) ->
        from x in base, where: x.id == ^r.id or (x.kind == "member" and x.target_id == ^tid)

      _ ->
        from x in base, where: x.id == ^r.id
    end
  end

  defp carry_out(actor, %Report{kind: "message", message_id: mid}, "deleted")
       when not is_nil(mid) do
    case Messaging.delete_message(actor, mid) do
      :ok -> :ok
      # Gone already: nothing left to delete.
      {:error, :not_found} -> :ok
      error -> error
    end
  end

  defp carry_out(_actor, _report, "deleted"), do: {:error, {:invalid, "resolution"}}
  defp carry_out(_actor, _report, _resolution), do: :ok

  # `new`: a report just came in (the apps notify then, not when one closes).
  defp tell_moderators(community_id, new, about) do
    payload = %{
      community_id: community_id,
      community_name: name(community_id),
      new: new
    }

    for user_id <- reviewers(community_id),
        # A new report about them is no news for them.
        user_id != about,
        do:
          Events.to_user(
            user_id,
            "reports_changed",
            Map.put(payload, :open, count_open(community_id, user_id))
          )

    :ok
  end

  defp reviewers(community_id) do
    Repo.all(
      from m in Membership,
        where: m.community_id == ^community_id and m.role in ["owner", "moderator"],
        select: m.user_id
    )
  end

  defp name(community_id),
    do:
      Repo.one(
        from c in Nosilence.Communities.Community, where: c.id == ^community_id, select: c.name
      )

  defp count_open(community_id, viewer_id),
    do:
      Repo.aggregate(
        from(r in Report,
          where: r.community_id == ^community_id and r.status == "open",
          where: is_nil(r.target_id) or r.target_id != ^viewer_id
        ),
        :count
      )

  defp to_payload({r, reporter, target, resolved_by, live_id, thread_id}) do
    %{
      id: r.id,
      kind: r.kind,
      category: r.category,
      note: r.note,
      status: r.status,
      resolution: r.resolution,
      resolved_by: resolved_by && resolved_by.display_name,
      resolved_at: r.resolved_at,
      reporter: person(reporter),
      target: person(target),
      message:
        r.kind == "message" &&
          %{
            id: r.message_id,
            channel_id: r.channel_id,
            # Sealed, or a webhook's text (ADR 0123).
            ciphertext: r.content && r.key_version && Base.encode64(r.content),
            text: r.content && is_nil(r.key_version) && r.content,
            key_version: r.key_version,
            inserted_at: r.message_at,
            # Still in the channel, and where (a thread's reply opens its thread).
            exists: not is_nil(live_id),
            thread_id: thread_id
          },
      at: r.inserted_at
    }
  end

  defp person(nil), do: nil

  defp person(%User{} = u),
    do: %{
      id: u.id,
      display_name: u.display_name,
      username: u.username,
      avatar: u.avatar_version,
      look: u.look
    }

  # Counted per person and community: the limit guards each community's
  # reports box, so a flood in one does not silence a report in another.
  # The word filter's reports count apart, so a flood the filter catches does
  # not use up a member's own reports.
  defp allowed(user, community_id, category) do
    key =
      if category == "word_filter",
        do: {user.id, community_id, :filter},
        else: {user.id, community_id}

    case Nosilence.RateLimit.hit(:report, key) do
      :ok -> :ok
      {:error, :rate_limited, ms} -> {:error, :rate_limited, :report, ms}
    end
  end

  defp category(c, _params) when c in @categories, do: {:ok, c}
  # The word filter reports messages only.
  defp category("word_filter", %{"message_id" => _}), do: {:ok, "word_filter"}
  defp category(_, _params), do: {:error, {:invalid, "category"}}

  defp resolution(r) when r in @resolutions, do: {:ok, r}
  defp resolution(_), do: {:error, {:invalid, "resolution"}}

  defp valid_status(s) when s in ["open", "closed"], do: :ok
  defp valid_status(_), do: {:error, {:invalid, "status"}}

  defp note(text) do
    with :error <- Nosilence.Words.optional(text, @max_note), do: {:error, {:invalid, "note"}}
  end
end
