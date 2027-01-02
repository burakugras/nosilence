# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Communities do
  @moduledoc """
  Communities context: communities, members and roles, channels and invites.

  Every function that acts for a user checks membership and `Policy` first.
  Non-members get `{:error, :not_found}`, never `:forbidden`, so they cannot
  learn which communities or channels exist.
  """

  use Gettext, backend: NosilenceWeb.Gettext
  import Ecto.Query

  alias Ecto.Multi
  alias Nosilence.Accounts.User

  alias Nosilence.Communities.{
    Categories,
    Category,
    Channel,
    Community,
    Invite,
    Membership,
    Policy,
    Templates
  }

  alias Nosilence.Events
  alias Nosilence.Repo
  alias Nosilence.SidebarPins

  @default_invite_hours 7 * 24
  @max_invite_hours 30 * 24

  ## Communities

  @doc """
  Creates a community owned by `user`, laid out by `attrs["template"]`
  (ADR 0124; "blank" when missing: a text and a voice channel, ADR 0036),
  named in the owner's language (ADR 0084).
  """
  def create_community(%User{} = user, attrs) do
    Nosilence.Once.run(attrs, &owned_with(user, &1), &make_community(user, attrs, &1))
  end

  defp owned_with(user, number) do
    found =
      Repo.one(
        from c in Community,
          join: m in Membership,
          on: m.community_id == c.id and m.user_id == ^user.id and m.role == "owner",
          where: c.client_id == ^number
      )

    found && {:ok, found}
  end

  defp make_community(user, attrs, number) do
    template = attrs["template"] || "blank"

    with true <- template in Templates.names() || :no_template,
         # Said at once; asked again in turn, when it is made.
         :ok <- room_for_community(user),
         :ok <- hit(:community_create, user) do
      {welcome, rules} = Templates.welcome(template, user.locale)

      user
      |> creation(
        Map.merge(attrs, %{"welcome" => welcome, "rules" => rules}),
        Templates.layout(template, user.locale),
        number
      )
      |> Repo.transaction()
      |> case do
        {:ok, %{community: community}} ->
          Events.memberships_changed(user.id)
          {:ok, community}

        # No room for it, or what is wrong with it.
        {:error, _step, reason, _} ->
          {:error, reason}
      end
    else
      :no_template ->
        {:error,
         %Community{}
         |> Community.changeset(attrs)
         |> Ecto.Changeset.add_error(:template, "is invalid")}

      error ->
        error
    end
  end

  defp room_for_community(user) do
    owned = from m in Membership, where: m.user_id == ^user.id and m.role == "owner"

    if Repo.aggregate(owned, :count) < most(:owned),
      do: :ok,
      else: {:error, :too_many_communities}
  end

  @doc "How many a person may own or be in, or a community may have."
  def most(what) do
    key =
      %{
        owned: :max_owned,
        joined: :max_joined,
        channels: :max_channels,
        invites: :max_invites
      }[what]

    Application.fetch_env!(:nosilence, __MODULE__) |> Keyword.fetch!(key)
  end

  defp hit(rule, user) do
    with {:error, :rate_limited, ms} <- Nosilence.RateLimit.hit(rule, user.id),
         do: {:error, :rate_limited, rule, ms}
  end

  defp creation(user, attrs, layout, number) do
    base =
      Multi.new()
      |> Multi.run(:room, fn _repo, _ ->
        with :ok <- Repo.in_turn(User, user.id, fn -> room_for_community(user) end),
             do: {:ok, :room}
      end)
      |> Multi.insert(
        :community,
        %Community{client_id: number}
        |> Community.changeset(attrs)
        |> Community.welcome_changeset(Map.take(attrs, ["welcome", "rules"]))
      )
      # The owner wrote (or kept) the rules: no welcome screen for them.
      |> Multi.insert(:membership, fn %{community: c} ->
        %Membership{
          community_id: c.id,
          user_id: user.id,
          role: "owner",
          onboarded_at: DateTime.utc_now(:second)
        }
      end)

    # Channels are numbered across the community, as the layout shows them.
    {multi, _} =
      layout
      |> Enum.with_index(1)
      |> Enum.reduce({base, 1}, fn {{category, channels}, at}, {multi, next} ->
        multi =
          Multi.insert(multi, {:category, at}, fn %{community: c} ->
            %Category{community_id: c.id, name: category, position: at}
          end)

        channels
        |> Enum.with_index(next)
        |> Enum.reduce({multi, next}, fn {{kind, name, capacity}, position}, {m, _} ->
          m =
            Multi.insert(m, {:channel, position}, fn %{:community => c, {:category, ^at} => cat} ->
              %Channel{community_id: c.id, category_id: cat.id, position: position}
              |> Channel.changeset(%{"name" => name, "kind" => kind, "capacity" => capacity})
            end)

          {m, position + 1}
        end)
      end)

    multi
  end

  @doc "Communities the user belongs to, each with the user's role."
  def list_communities(%User{id: user_id}) do
    Repo.all(
      from c in Community,
        join: m in Membership,
        on: m.community_id == c.id and m.user_id == ^user_id,
        order_by: [asc: c.name],
        select: %{community: c, role: m.role}
    )
  end

  @doc "Ids of the channels holding messages (all of them) per community, `%{community_id => [channel_id]}`."
  def message_channels_of(community_ids) do
    Repo.all(
      from c in Channel,
        where: c.community_id in ^community_ids,
        select: {c.community_id, c.id}
    )
    |> Enum.group_by(&elem(&1, 0), &elem(&1, 1))
  end

  @doc "The channels of the given communities, in each community's order."
  def channels_of(community_ids) do
    Repo.all(
      from c in Channel,
        where: c.community_id in ^community_ids,
        order_by: [c.community_id, c.position, c.inserted_at, c.name]
    )
  end

  @doc "The community, its categories and channels and the user's membership, for members only."
  def get_community(%User{} = user, community_id) do
    with {:ok, membership} <- authorize(user, community_id, :view) do
      community = Repo.get!(Community, community_id)

      channels =
        Repo.all(
          from ch in Channel,
            where: ch.community_id == ^community.id,
            order_by: [ch.position, ch.inserted_at, ch.name]
        )

      {:ok,
       %{
         community: community,
         categories: Categories.list(community.id),
         channels: channels,
         membership: membership
       }}
    end
  end

  @doc """
  Deletes the community for everyone. Returns the ids of its voice channels
  (their LiveKit rooms) so callers can close them.
  """
  def delete_community(%User{} = user, community_id) do
    with {:ok, membership} <- authorize(user, community_id, :delete_community) do
      {:ok, %{voice_rooms: erase(membership.community_id)}}
    end
  end

  @doc """
  Deletes a community with its files, whoever decided it: its owner, or time
  (`Succession`). Returns the ids of its voice channels.
  """
  def erase(community_id) do
    rooms = voice_rooms(community_id)
    Nosilence.CommunityEmoji.delete_pictures(community_id)
    Nosilence.CommunitySounds.delete_files(community_id)
    Repo.delete_all(from c in Community, where: c.id == ^community_id)
    Events.broadcast(community_id, "community_deleted", %{})
    rooms
  end

  @doc """
  Renames a community. Owner only (as deleting it). Its members are told on
  their own topics (the rail, the voice panel) and on the community's topic
  (its open pages).
  """
  def rename_community(%User{} = user, community_id, name),
    do: update_community(user, community_id, %{"name" => name})

  @doc """
  The owner sets the welcome text and the rules (ADR 0125). Members' apps
  load the community again. Rules hold for those who join after they first
  came; nobody is asked to accept changed rules again.
  """
  def set_welcome(%User{} = user, community_id, attrs) do
    with {:ok, membership} <- authorize(user, community_id, :rename_community),
         before = Repo.get!(Community, membership.community_id),
         {:ok, community} <-
           before
           |> Community.welcome_changeset(Map.take(attrs, ["welcome", "rules"]))
           |> Repo.update() do
      # The first rules hold for those who join from now on, not for those
      # already in.
      if before.rules == [] and community.rules != [] do
        Repo.update_all(
          from(m in Membership,
            where: m.community_id == ^community.id and is_nil(m.onboarded_at)
          ),
          set: [onboarded_at: DateTime.utc_now(:second)]
        )
      end

      Events.broadcast(community.id, "community_updated", %{
        community_id: community.id,
        name: community.name
      })

      {:ok, community}
    end
  end

  @doc """
  The member went through the welcome screen (ADR 0125): they may write now,
  and the channels in `muted` (theirs to skip) are set to no notifications.
  """
  def finish_onboarding(%User{} = user, community_id, muted) when is_list(muted) do
    with {:ok, membership} <- authorize(user, community_id, :view) do
      ids =
        Repo.all(
          from c in Channel,
            where: c.community_id == ^membership.community_id,
            select: c.id
        )

      for id <- ids,
          id in muted,
          do: Nosilence.NotificationSettings.put(user, "channel", id, %{"level" => "none"})

      Repo.update_all(
        from(m in Membership, where: m.id == ^membership.id and is_nil(m.onboarded_at)),
        set: [onboarded_at: DateTime.utc_now(:second)]
      )

      :ok
    end
  end

  def finish_onboarding(_user, _community_id, _muted), do: {:error, {:invalid, "muted"}}

  @doc "Whether the member still has the rules to accept (ADR 0125)."
  def rules_pending?(%Membership{onboarded_at: nil, community_id: id}),
    do: Repo.exists?(from c in Community, where: c.id == ^id and c.rules != ^[])

  def rules_pending?(%Membership{}), do: false

  @doc """
  Changes the community's name, colour (ADR 0072) or whether its calls have
  sound effects (ADR 0052). Owner only. Members hear of a new name on the community and
  their own topics; of sound effects on their own topic, since a call goes on
  while another community is on screen.
  """
  def update_community(%User{} = user, community_id, attrs) do
    attrs = Map.take(attrs, ["name", "sound_effects", "color"])

    with {:ok, membership} <- authorize(user, community_id, :rename_community),
         before = Repo.get!(Community, membership.community_id),
         {:ok, community} <- before |> Community.changeset(attrs) |> Repo.update() do
      members =
        Repo.all(from m in Membership, where: m.community_id == ^community.id, select: m.user_id)

      if community.name != before.name do
        payload = %{community_id: community.id, name: community.name}
        Events.broadcast(community.id, "community_updated", payload)
        for member <- members, do: Events.to_user(member, "community_renamed", payload)
      end

      if community.sound_effects != before.sound_effects do
        payload = %{community_id: community.id, sound_effects: community.sound_effects}

        Events.broadcast(
          community.id,
          "community_updated",
          Map.put(payload, :name, community.name)
        )

        for member <- members, do: Events.to_user(member, "sound_effects_changed", payload)
      end

      # A new colour: open pages reload; the rail of every member repaints.
      if community.color != before.color, do: announce_style(community)

      {:ok, community}
    end
  end

  @doc "Tells open pages and every member's rail of a new colour or picture."
  def announce_style(%Community{} = c) do
    payload = %{community_id: c.id, color: c.color, picture: c.picture_version}
    Events.broadcast(c.id, "community_updated", Map.put(payload, :name, c.name))

    for member <-
          Repo.all(from m in Membership, where: m.community_id == ^c.id, select: m.user_id),
        do: Events.to_user(member, "community_restyled", payload)

    :ok
  end

  ## Members

  def list_members(%User{} = user, community_id) do
    with {:ok, _} <- authorize(user, community_id, :view) do
      {:ok,
       Repo.all(
         from m in Membership,
           join: u in assoc(m, :user),
           where: m.community_id == ^community_id,
           order_by: [desc: m.role == "owner", desc: m.role == "moderator", asc: u.display_name],
           select: %{
             user_id: u.id,
             display_name: u.display_name,
             username: u.username,
             avatar: u.avatar_version,
             look: u.look,
             role: m.role,
             timed_out_until: m.timed_out_until
           }
       )}
    end
  end

  @doc """
  Removes a member (not the owner). Their live connections are closed through a
  `member_removed` event; the voice room ids are returned so callers can also
  remove them from voice.
  """
  def remove_member(%User{} = actor, community_id, member_user_id) do
    removed =
      in_turn(community_id, fn ->
        with {:ok, target} <- act_on(actor, community_id, member_user_id, :remove_member),
             :ok <- take_out(target) do
          cid = target.community_id
          stop_links_of(cid, target.user_id)
          Nosilence.Moderation.record(cid, actor, target.user_id, "remove", nil, %{})
          {:ok, target}
        end
      end)

    with {:ok, target} <- removed do
      Events.broadcast(target.community_id, "member_removed", %{user_id: target.user_id})
      Nosilence.Messaging.leave_groups(target.community_id, target.user_id)
      # What follows goes with a new key they never get (ADR 0030).
      Nosilence.GroupKeys.rotation_needed({:community, target.community_id})
      {:ok, %{voice_rooms: voice_rooms(target.community_id)}}
    end
  end

  @doc """
  The links someone holds end with a decision against them: a webhook's posts
  (ADR 0205), and invites they could come back with, or send others
  (ADR 0213). Called in `in_turn/2`.
  """
  def stop_links_of(community_id, user_id) do
    Nosilence.Webhooks.stop_of(community_id, user_id)

    Repo.update_all(
      from(i in active_invites(),
        where: i.community_id == ^community_id and i.created_by_id == ^user_id
      ),
      set: [revoked_at: DateTime.utc_now(:second)]
    )

    :ok
  end

  @doc """
  Runs `fun` while nobody else changes who is in the community, or as what
  (ADR 0189). Joining, leaving, removing, banning, roles and handing over all
  go through it, so there is always one owner and a ban always holds.
  """
  def in_turn(community_id, fun) do
    case Ecto.UUID.cast(community_id) do
      {:ok, id} -> Repo.in_turn(Community, id, fun)
      :error -> {:error, :not_found}
    end
  end

  @doc """
  The target's membership if `actor` may perform `action` on them: the action
  is allowed for the actor's role and the actor ranks above the target.
  """
  def act_on(%User{} = actor, community_id, target_user_id, action) do
    with {:ok, membership} <- authorize(actor, community_id, action),
         {:ok, target_id} <- Ecto.UUID.cast(target_user_id),
         %Membership{} = target <-
           Repo.get_by(Membership, community_id: membership.community_id, user_id: target_id) do
      if Policy.outranks?(membership, target.role), do: {:ok, target}, else: {:error, :forbidden}
    else
      :error -> {:error, :not_found}
      nil -> {:error, :not_found}
      error -> error
    end
  end

  @doc "Makes a member a moderator or a moderator a member. Owner only."
  def set_role(%User{} = owner, community_id, user_id, role)
      when role in ["moderator", "member"] do
    changed =
      in_turn(community_id, fn ->
        with {:ok, target} <- act_on(owner, community_id, user_id, :manage_roles),
             do: {:ok, target |> Ecto.Changeset.change(role: role) |> Repo.update!()}
      end)

    with {:ok, target} <- changed do
      Events.broadcast(target.community_id, "member_updated", %{
        user_id: target.user_id,
        role: role
      })

      :ok
    end
  end

  def set_role(_owner, _community_id, _user_id, _role), do: {:error, {:invalid, "role"}}

  @doc """
  Ends a membership, by whichever way someone goes; called in `in_turn/2`.
  A timeout that is not over is kept for when they come back.
  """
  def take_out(%Membership{} = membership) do
    with :ok <- Repo.remove(membership) do
      Nosilence.Moderation.keep_timeout(membership)
      Nosilence.CommunityStats.member_left(membership.community_id)
      :ok
    end
  end

  @doc "Leaves a community. The owner cannot leave; they delete the community instead."
  def leave_community(%User{} = user, community_id) do
    left =
      in_turn(community_id, fn ->
        with {:ok, membership} <- authorize(user, community_id, :leave),
             :ok <- take_out(membership),
             do: {:ok, membership}
      end)

    with {:ok, membership} <- left do
      Events.broadcast(membership.community_id, "member_removed", %{user_id: user.id})
      Nosilence.Messaging.leave_groups(membership.community_id, user.id)
      Nosilence.GroupKeys.rotation_needed({:community, membership.community_id})
      :ok
    end
  end

  ## Channels

  def create_channel(%User{} = user, community_id, attrs) do
    with {:ok, membership} <- authorize(user, community_id, :create_channel) do
      cid = membership.community_id
      Nosilence.Once.run(attrs, &channel_with(cid, &1), &make_channel(cid, attrs, &1))
    end
  end

  defp channel_with(cid, number) do
    with %Channel{} = channel <- Repo.get_by(Channel, client_id: number, community_id: cid),
         do: {:ok, channel}
  end

  defp make_channel(cid, attrs, number) do
    with {:ok, ch} = made <- in_turn(cid, fn -> make_channel_now(cid, attrs, number) end) do
      Events.broadcast(ch.community_id, "channel_created", %{
        id: ch.id,
        name: ch.name,
        kind: ch.kind,
        capacity: ch.capacity,
        category_id: ch.category_id
      })

      made
    end
  end

  defp make_channel_now(cid, attrs, number) do
    with {:ok, category_id} <- channel_category(cid, attrs),
         :ok <- room_for_channel(cid) do
      last =
        Repo.one(from ch in Channel, where: ch.community_id == ^cid, select: max(ch.position)) ||
          0

      %Channel{
        community_id: cid,
        position: last + 1,
        category_id: category_id,
        client_id: number
      }
      |> Channel.changeset(Map.take(attrs, ["name", "kind", "capacity"]))
      |> Repo.insert()
    end
  end

  # The chosen category (any of the community's, or none with ""), else the
  # one where channels of this kind are (ADR 0036).
  defp room_for_channel(community_id) do
    count = Repo.aggregate(from(ch in Channel, where: ch.community_id == ^community_id), :count)
    if count < most(:channels), do: :ok, else: {:error, :too_many_channels}
  end

  defp channel_category(community_id, attrs) do
    case Map.fetch(attrs, "category_id") do
      {:ok, ""} -> {:ok, nil}
      {:ok, id} -> Categories.check(community_id, id)
      :error -> {:ok, Categories.default_for(community_id, attrs["kind"] || "voice")}
    end
  end

  @doc "Renames a channel. Owner only."
  def rename_channel(%User{} = user, channel_id, name) do
    with {:ok, channel, _} <- authorize_channel(user, channel_id, :manage_channels) do
      channel
      |> Ecto.Changeset.cast(%{"name" => name}, [:name])
      |> Nosilence.Communities.Names.validate(:name, max: 32)
      |> Repo.update()
      |> tap(fn
        {:ok, ch} ->
          Events.broadcast(ch.community_id, "channels_changed", %{})
          SidebarPins.tell(SidebarPins.holders(ch.id))

        _ ->
          :ok
      end)
    end
  end

  @doc """
  Makes a text channel an announcement channel (ADR 0131), or an ordinary one
  again: everyone reads it, only moderators and the owner write (threads
  too). Owner only.
  """
  def set_announcement(%User{} = user, channel_id, on) when is_boolean(on) do
    with {:ok, channel, _} <- authorize_channel(user, channel_id, :manage_channels) do
      cond do
        channel.kind != "text" ->
          {:error, {:invalid, "announcement"}}

        channel.announcement == on ->
          {:ok, channel}

        true ->
          updated = channel |> Ecto.Changeset.change(announcement: on) |> Repo.update!()
          Events.broadcast(channel.community_id, "channels_changed", %{})
          SidebarPins.tell(SidebarPins.holders(channel.id))
          {:ok, updated}
      end
    end
  end

  def set_announcement(_user, _channel_id, _on), do: {:error, {:invalid, "announcement"}}

  @doc "`:ok` if the member may write in the channel: not in an announcement one (ADR 0131)."
  def may_write(%Channel{announcement: true}, %Membership{role: role})
      when role not in ~w(owner moderator),
      do: {:error, :announcement_only}

  def may_write(%Channel{}, _membership), do: :ok

  @doc "Deletes a channel and everything in it. Owner only. Returns the channel."
  def delete_channel(%User{} = user, channel_id) do
    with {:ok, channel, _} <- authorize_channel(user, channel_id, :manage_channels),
         holders = SidebarPins.holders(channel.id),
         :ok <- Repo.remove(channel) do
      Events.broadcast(channel.community_id, "channels_changed", %{})
      SidebarPins.tell(holders)
      {:ok, channel}
    end
  end

  @doc "Puts the community's channels in the given order (a list of all their ids). Owner only."
  def reorder_channels(%User{} = user, community_id, ids) when is_list(ids) do
    with {:ok, membership} <- authorize(user, community_id, :manage_channels) do
      cid = membership.community_id

      # In turn: two orders saved at once locked the rows against each other.
      with :ok <- in_turn(cid, fn -> order_now(cid, ids) end) do
        Events.broadcast(cid, "channels_changed", %{})
        :ok
      end
    end
  end

  def reorder_channels(_user, _community_id, _ids), do: {:error, {:invalid, "ids"}}

  defp order_now(cid, ids) do
    current = Repo.all(from ch in Channel, where: ch.community_id == ^cid, select: ch.id)

    if Enum.sort(current) == Enum.sort(ids) do
      for {id, pos} <- Enum.with_index(ids, 1),
          do: Repo.update_all(from(ch in Channel, where: ch.id == ^id), set: [position: pos])

      :ok
    else
      {:error, {:invalid, "ids"}}
    end
  end

  @doc "The community a channel belongs to (for server-side events, no user check)."
  def community_of_channel(channel_id) do
    with {:ok, id} <- Ecto.UUID.cast(channel_id),
         community_id when is_binary(community_id) <-
           Repo.one(from ch in Channel, where: ch.id == ^id, select: ch.community_id) do
      {:ok, community_id}
    else
      _ -> {:error, :not_found}
    end
  end

  @doc "A voice channel the user may join, or `{:error, :not_found}`."
  def get_channel_for_voice(%User{} = user, channel_id) do
    case authorize_channel(user, channel_id, :join_voice) do
      {:ok, %Channel{kind: "voice"} = channel, _} -> {:ok, channel}
      {:error, {:timed_out, _}} = error -> error
      _ -> {:error, :not_found}
    end
  end

  @doc "Ids of the community's voice channels (their LiveKit rooms)."
  def voice_room_ids(community_id), do: voice_rooms(community_id)

  defp voice_rooms(community_id) do
    Repo.all(
      from ch in Channel,
        where: ch.community_id == ^community_id and ch.kind == "voice",
        select: ch.id
    )
  end

  ## Invites

  @doc """
  Creates an invite link. Options: `"expires_in_hours"` (1 to 720, default 168)
  and `"max_uses"` (1 to 1000, or nil for unlimited). Returns the raw token
  once; only its hash is stored.
  """
  def create_invite(%User{} = user, community_id, opts \\ %{}) do
    with {:ok, _} <- authorize(user, community_id, :manage_invites),
         {:ok, hours} <-
           int_option(opts, "expires_in_hours", @default_invite_hours, 1..@max_invite_hours),
         {:ok, max_uses} <- int_option(opts, "max_uses", nil, 1..1000),
         raw = :crypto.strong_rand_bytes(32),
         invite = %Invite{
           community_id: community_id,
           created_by_id: user.id,
           token_hash: hash(raw),
           expires_at: DateTime.add(DateTime.utc_now(:second), hours, :hour),
           max_uses: max_uses
         },
         {:ok, invite} <-
           in_turn(community_id, fn ->
             with :ok <- room_for_invite(community_id),
                  :ok <- hit(:invite_create, user),
                  do: {:ok, Repo.insert!(invite)}
           end) do
      Nosilence.Moderation.changed(community_id)
      {:ok, Base.url_encode64(raw, padding: false), invite}
    end
  end

  defp room_for_invite(community_id) do
    active = from i in active_invites(), where: i.community_id == ^community_id
    if Repo.aggregate(active, :count) < most(:invites), do: :ok, else: {:error, :too_many_invites}
  end

  @doc "The ids of a community's owner and moderators."
  def moderators(community_id) do
    Repo.all(
      from m in Membership,
        where: m.community_id == ^community_id and m.role in ["owner", "moderator"],
        select: m.user_id
    )
  end

  @doc "Active invites of a community (not expired, revoked or used up), for its owner."
  def list_invites(%User{} = user, community_id) do
    with {:ok, _} <- authorize(user, community_id, :manage_invites) do
      {:ok,
       Repo.all(
         from i in active_invites(),
           where: i.community_id == ^community_id,
           order_by: [desc: i.inserted_at]
       )}
    end
  end

  def revoke_invite(%User{} = user, invite_id) do
    with {:ok, _} <- Ecto.UUID.cast(invite_id),
         %Invite{} = invite <- Repo.get(Invite, invite_id),
         {:ok, _} <- authorize(user, invite.community_id, :manage_invites) do
      invite |> Ecto.Changeset.change(revoked_at: DateTime.utc_now(:second)) |> Repo.update!()
      Nosilence.Moderation.changed(invite.community_id)
    else
      _ -> {:error, :not_found}
    end
  end

  @doc "What an invite leads to, so the user can decide before joining."
  def preview_invite(token) do
    case find_active_invite(token) do
      %Invite{} = invite -> {:ok, %{community: Repo.get!(Community, invite.community_id)}}
      nil -> {:error, :invalid_invite}
    end
  end

  @doc """
  Joins the community behind an invite. Already being a member is fine and does
  not use up the invite. The use counter is increased in the same statement that
  checks the limits, so two people cannot both take the last use. A second
  click finds the user already in, even when the first one took the last use.
  """
  def accept_invite(%User{} = user, token) do
    with %Invite{} = invite <- find_active_invite(token) || already_in(user, token) do
      cid = invite.community_id

      joined =
        in_turn(cid, fn ->
          cond do
            Repo.get_by(Membership, community_id: cid, user_id: user.id) -> :already
            Nosilence.Moderation.banned?(cid, user.id) -> {:error, :banned}
            true -> with :ok <- may_join(user), do: use_invite(user, invite)
          end
        end)

      case joined do
        :already -> joined_community(cid)
        :ok -> announce_join(user, invite)
        error -> error
      end
    end
  end

  # Each join is told to every member, and each leaving costs a new key for all
  # (ADR 0030): coming and going without end would be work for everyone.
  defp may_join(user) do
    mine = from m in Membership, where: m.user_id == ^user.id

    if Repo.aggregate(mine, :count) >= most(:joined),
      do: {:error, :too_many_joined},
      else: hit(:community_join, user)
  end

  # The link is used up or over, but the user is in: with its last use, say.
  defp already_in(user, token) do
    with %Invite{community_id: cid} <- find_invite(Invite, token),
         %Membership{} <- Repo.get_by(Membership, community_id: cid, user_id: user.id) do
      joined_community(cid)
    else
      _ -> {:error, :invalid_invite}
    end
  end

  # Deleted while the user was joining: the link leads nowhere now.
  defp joined_community(id) do
    case Repo.get(Community, id) do
      nil -> {:error, :invalid_invite}
      community -> {:ok, community}
    end
  end

  defp use_invite(user, invite) do
    {count, _} =
      Repo.update_all(from(i in active_invites(), where: i.id == ^invite.id), inc: [uses: 1])

    if count == 1 do
      Repo.insert!(%Membership{
        community_id: invite.community_id,
        user_id: user.id,
        role: "member",
        timed_out_until: Nosilence.Moderation.take_timeout(invite.community_id, user.id)
      })

      Nosilence.CommunityStats.member_joined(invite.community_id, invite.id)
      Nosilence.Messaging.caught_up(user.id, invite.community_id)
      :ok
    else
      {:error, :invalid_invite}
    end
  end

  defp announce_join(user, invite) do
    Events.broadcast(invite.community_id, "member_joined", %{
      user_id: user.id,
      display_name: user.display_name
    })

    Events.memberships_changed(user.id)
    # One more use of the invite.
    Nosilence.Moderation.changed(invite.community_id)
    joined_community(invite.community_id)
  end

  ## Account deletion and export (used by Nosilence.Privacy)

  @doc "Communities the user owns, with how many members each has."
  def owned_communities(%User{id: user_id}) do
    Repo.all(
      from c in Community,
        join: m in Membership,
        on: m.community_id == c.id and m.user_id == ^user_id and m.role == "owner",
        join: all in Membership,
        on: all.community_id == c.id,
        group_by: c.id,
        order_by: c.name,
        select: %{id: c.id, name: c.name, member_count: count(all.id)}
    )
  end

  @doc "The user's memberships, for their data export."
  def memberships_of(%User{id: user_id}) do
    Repo.all(
      from m in Membership,
        join: c in assoc(m, :community),
        where: m.user_id == ^user_id,
        order_by: m.inserted_at,
        select: %{community: c.name, role: m.role, joined_at: m.inserted_at}
    )
  end

  @doc "Invites the user created, for their data export."
  def invites_created_by(%User{id: user_id}) do
    Repo.all(
      from i in Invite,
        join: c in Community,
        on: c.id == i.community_id,
        where: i.created_by_id == ^user_id,
        order_by: i.inserted_at,
        select: %{
          community: c.name,
          created_at: i.inserted_at,
          expires_at: i.expires_at,
          uses: i.uses
        }
    )
  end

  @doc "Ids of the voice channels (LiveKit rooms) of the communities the user is in."
  def voice_rooms_of(%User{id: user_id}) do
    Repo.all(
      from ch in Channel,
        join: m in Membership,
        on: m.community_id == ch.community_id and m.user_id == ^user_id,
        where: ch.kind == "voice",
        select: ch.id
    )
  end

  @doc "Ids of the communities the user is a member of (not owner)."
  def member_community_ids(%User{id: user_id}) do
    Repo.all(
      from m in Membership,
        where: m.user_id == ^user_id and m.role != "owner",
        select: m.community_id
    )
  end

  @doc "Deletes invites that expired, were revoked or used up more than `days` ago."
  def delete_stale_invites(days) do
    cutoff = DateTime.add(DateTime.utc_now(:second), -days, :day)

    {count, _} =
      Repo.delete_all(
        from i in Invite,
          where:
            i.expires_at < ^cutoff or i.revoked_at < ^cutoff or
              (not is_nil(i.max_uses) and i.uses >= i.max_uses and i.inserted_at < ^cutoff)
      )

    count
  end

  defp find_active_invite(token), do: find_invite(active_invites(), token)

  defp find_invite(invites, token) when is_binary(token) do
    case Base.url_decode64(token, padding: false) do
      {:ok, raw} when byte_size(raw) == 32 ->
        Repo.one(from i in invites, where: i.token_hash == ^hash(raw))

      _ ->
        nil
    end
  end

  defp find_invite(_invites, _token), do: nil

  defp active_invites do
    now = DateTime.utc_now(:second)

    from i in Invite,
      where:
        is_nil(i.revoked_at) and i.expires_at > ^now and
          (is_nil(i.max_uses) or i.uses < i.max_uses)
  end

  ## Authorisation

  @doc """
  The user's membership if they may perform `action` in the community.
  `{:error, :not_found}` for non-members, `{:error, :forbidden}` for members
  whose role does not allow it. Other contexts use this instead of reading
  memberships themselves.
  """
  # A timeout leaves reading only (ADR 0034), a moderator as well (ADR 0205).
  @timed_out_can [:view, :leave, :view_moderation_log, :review_reports]

  def authorize(%User{id: user_id}, community_id, action) do
    with {:ok, community_id} <- Ecto.UUID.cast(community_id),
         %Membership{} = membership <-
           Repo.get_by(Membership, community_id: community_id, user_id: user_id) do
      with :ok <- allowed(membership, action), do: {:ok, membership}
    else
      _ -> {:error, :not_found}
    end
  end

  @doc "The same for a membership at hand: `:ok` or an error."
  def allowed(%Membership{} = membership, action) do
    cond do
      not Policy.can?(membership, action) ->
        {:error, :forbidden}

      action not in @timed_out_can and Nosilence.Moderation.timed_out?(membership) ->
        {:error, {:timed_out, membership.timed_out_until}}

      # The welcome screen's rules first (ADR 0125); reading is open.
      action == :send_message and rules_pending?(membership) ->
        {:error, :rules_not_accepted}

      true ->
        :ok
    end
  end

  @doc "Like `authorize/3`, for the community that owns a channel."
  def authorize_channel(%User{} = user, channel_id, action) do
    with {:ok, _} <- Ecto.UUID.cast(channel_id),
         %Channel{} = channel <- Repo.get(Channel, channel_id),
         {:ok, membership} <- authorize(user, channel.community_id, action) do
      {:ok, channel, membership}
    else
      {:error, :forbidden} -> {:error, :forbidden}
      {:error, {:timed_out, _}} = error -> error
      {:error, :rules_not_accepted} = error -> error
      _ -> {:error, :not_found}
    end
  end

  defp int_option(opts, key, default, range) do
    case Map.get(opts, key) do
      nil ->
        {:ok, default}

      value when is_integer(value) ->
        if value in range, do: {:ok, value}, else: {:error, {:invalid, key}}

      _ ->
        {:error, {:invalid, key}}
    end
  end

  defp hash(raw), do: :crypto.hash(:sha256, raw)
end
