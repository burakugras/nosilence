# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Communities.Categories do
  @moduledoc """
  Channel categories and the order of everything in the channel list
  (ADR 0036). Owner only, like channels (ADR 0012).

  A category holds text and voice channels alike; channels without one are
  shown above all categories. The order is saved as a whole (`set_layout/3`),
  so two people arranging at once cannot leave a half-applied mix; saves of
  one community wait for each other (ADR 0155).
  """

  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.Communities
  alias Nosilence.Communities.{Category, Channel, Community}
  alias Nosilence.Events
  alias Nosilence.Repo

  @max_categories 50

  @doc "The community's categories in order."
  def list(community_id),
    do:
      Repo.all(
        from c in Category,
          where: c.community_id == ^community_id,
          order_by: [c.position, c.inserted_at]
      )

  @doc "Adds a category at the end."
  def create(%User{} = user, community_id, name, params \\ %{}) do
    with {:ok, membership} <- Communities.authorize(user, community_id, :manage_channels) do
      cid = membership.community_id
      Nosilence.Once.run(params, &made_before(cid, &1), &make(cid, name, &1))
    end
  end

  defp made_before(cid, number) do
    with %Category{} = category <- Repo.get_by(Category, client_id: number, community_id: cid),
         do: {:ok, category}
  end

  defp make(cid, name, number),
    do: cid |> Communities.in_turn(fn -> make_now(cid, name, number) end) |> tap(&changed/1)

  defp make_now(cid, name, number) do
    {count, last} =
      Repo.one(
        from c in Category,
          where: c.community_id == ^cid,
          select: {count(c.id), max(c.position)}
      )

    if count >= @max_categories do
      {:error, {:invalid, "categories"}}
    else
      %Category{community_id: cid, position: (last || 0) + 1, client_id: number}
      |> Category.changeset(%{"name" => name})
      |> Repo.insert()
    end
  end

  def rename(%User{} = user, category_id, name) do
    with {:ok, category} <- owned(user, category_id) do
      category
      |> Category.changeset(%{"name" => name})
      |> Repo.update()
      |> tap(&changed/1)
    end
  end

  @doc "Deletes a category; its channels stay, above all categories."
  def delete(%User{} = user, category_id) do
    with {:ok, category} <- owned(user, category_id),
         :ok <- Repo.remove(category) do
      Events.broadcast(category.community_id, "channels_changed", %{})
      :ok
    end
  end

  @doc """
  Saves the whole order: `categories` (every category id, in order) and
  `channels` (every channel as `%{"id", "category_id"}`, in order; the
  category may be nil). Anything missing or foreign is refused.
  """
  def set_layout(%User{} = user, community_id, %{"categories" => cats, "channels" => chans})
      when is_list(cats) and is_list(chans) do
    with {:ok, membership} <- Communities.authorize(user, community_id, :manage_channels),
         cid = membership.community_id,
         {:ok, placed} <- placements(chans),
         :ok <-
           same(cats, Repo.all(from c in Category, where: c.community_id == ^cid, select: c.id)),
         :ok <-
           same(
             Enum.map(placed, &elem(&1, 0)),
             Repo.all(from ch in Channel, where: ch.community_id == ^cid, select: ch.id)
           ),
         true <-
           Enum.all?(placed, fn {_, cat} -> is_nil(cat) or cat in cats end) ||
             {:error, {:invalid, "channels"}} do
      Repo.transaction(fn ->
        # Two saves lock the rows in their own orders: without a lock taken
        # first, they deadlock. Not a key lock, so messages and joins go on.
        Repo.one!(
          from c in Community, where: c.id == ^cid, select: c.id, lock: "FOR NO KEY UPDATE"
        )

        for {id, pos} <- Enum.with_index(cats, 1),
            do: Repo.update_all(from(c in Category, where: c.id == ^id), set: [position: pos])

        for {{id, cat}, pos} <- Enum.with_index(placed, 1),
            do:
              Repo.update_all(from(ch in Channel, where: ch.id == ^id),
                set: [position: pos, category_id: cat]
              )
      end)

      Events.broadcast(cid, "channels_changed", %{})
      :ok
    end
  end

  def set_layout(_user, _community_id, _layout), do: {:error, {:invalid, "layout"}}

  @doc """
  Where a new channel goes when none is chosen: the category of the last
  channel of its kind, so a new text channel joins the other text channels.
  """
  def default_for(community_id, kind) do
    Repo.one(
      from ch in Channel,
        where: ch.community_id == ^community_id and ch.kind == ^kind,
        order_by: [desc: ch.position],
        limit: 1,
        select: ch.category_id
    )
  end

  @doc "`{:ok, id}` if the category is in the community (nil is fine), for a new channel."
  def check(_community_id, nil), do: {:ok, nil}

  def check(community_id, id) when is_binary(id) do
    with {:ok, id} <- Ecto.UUID.cast(id),
         true <-
           Repo.exists?(
             from c in Category, where: c.id == ^id and c.community_id == ^community_id
           ) do
      {:ok, id}
    else
      _ -> {:error, {:invalid, "category_id"}}
    end
  end

  def check(_community_id, _), do: {:error, {:invalid, "category_id"}}

  defp placements(chans) do
    placed =
      Enum.map(chans, fn
        %{"id" => id} = c when is_binary(id) -> {id, c["category_id"]}
        _ -> :bad
      end)

    if Enum.any?(placed, &(&1 == :bad)) or
         Enum.any?(placed, fn {_, cat} -> not (is_nil(cat) or is_binary(cat)) end),
       do: {:error, {:invalid, "channels"}},
       else: {:ok, placed}
  end

  # Exactly the same ids, each once.
  defp same(given, existing) do
    if length(given) == length(Enum.uniq(given)) and Enum.sort(given) == Enum.sort(existing),
      do: :ok,
      else: {:error, {:invalid, "layout"}}
  end

  defp owned(user, category_id) do
    with {:ok, id} <- Ecto.UUID.cast(category_id),
         %Category{} = category <- Repo.get(Category, id),
         {:ok, _} <- Communities.authorize(user, category.community_id, :manage_channels) do
      {:ok, category}
    else
      {:error, :forbidden} -> {:error, :forbidden}
      _ -> {:error, :not_found}
    end
  end

  defp changed({:ok, %Category{community_id: cid}}),
    do: Events.broadcast(cid, "channels_changed", %{})

  defp changed(_), do: :ok
end
