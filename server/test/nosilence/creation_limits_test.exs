# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.CreationLimitsTest do
  # How much one person may make (ADR 0183). Not async: the limits are lowered.
  use NosilenceWeb.ConnCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.{Communities, Social}

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    Map.put(community_fixture(owner), :owner, owner)
  end

  defp lowered(module, change) do
    before = Application.fetch_env!(:nosilence, module)
    Application.put_env(:nosilence, module, Keyword.merge(before, change))
    on_exit(fn -> Application.put_env(:nosilence, module, before) end)
  end

  test "communities owned, and made in an hour", %{owner: owner} do
    lowered(Communities, max_owned: 2)
    assert {:ok, _} = Communities.create_community(owner, %{"name" => "Two"})

    assert {:error, :too_many_communities} =
             Communities.create_community(owner, %{"name" => "Three"})

    lowered(Communities, max_owned: 50)
    lowered(Nosilence.RateLimit, community_create: [limit: 3, window: 60_000])
    assert {:ok, _} = Communities.create_community(owner, %{"name" => "Three"})

    assert {:error, :rate_limited, :community_create, ms} =
             Communities.create_community(owner, %{"name" => "Four"})

    assert ms > 0
  end

  test "channels and active invites of a community", %{owner: owner, community: c} do
    lowered(Communities, max_channels: 3, max_invites: 1)
    assert {:ok, _} = Communities.create_channel(owner, c.id, %{"name" => "a", "kind" => "text"})

    assert {:error, :too_many_channels} =
             Communities.create_channel(owner, c.id, %{"name" => "b", "kind" => "text"})

    assert {:ok, _, invite} = Communities.create_invite(owner, c.id)
    assert {:error, :too_many_invites} = Communities.create_invite(owner, c.id)
    # A revoked one makes room.
    :ok = Communities.revoke_invite(owner, invite.id)
    assert {:ok, _, _} = Communities.create_invite(owner, c.id)
  end

  test "an existing conversation opens however many were started", %{owner: owner} = ctx do
    lowered(Nosilence.RateLimit, conversation_create: [limit: 1, window: 60_000])
    [one, two] = for n <- 1..2, do: confirmed_user_fixture(%{"display_name" => "Friend #{n}"})
    for f <- [one, two], do: :ok = join_fixture(owner, ctx.community, f)
    assert {:ok, first} = Social.open_direct(owner, one.id)
    assert {:error, :rate_limited, :conversation_create, _} = Social.open_direct(owner, two.id)
    assert {:ok, again} = Social.open_direct(owner, one.id)
    assert again.id == first.id
  end

  test "the app is told in words", %{conn: conn, owner: owner} do
    lowered(Communities, max_owned: 1)

    body =
      conn
      |> put_req_cookie(
        NosilenceWeb.UserAuth.cookie_name(),
        Nosilence.Accounts.create_session(owner)
      )
      |> put_req_header("content-type", "application/json")
      |> post(~p"/api/communities", Jason.encode!(%{"name" => "More"}))
      |> json_response(422)

    assert body["error"] =~ "up to 1 communities"
  end
end
