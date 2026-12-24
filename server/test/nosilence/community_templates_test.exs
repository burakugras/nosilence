# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.CommunityTemplatesTest do
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures

  alias Nosilence.{Accounts, Communities}
  alias Nosilence.Communities.Templates

  defp layout_of(user, community) do
    {:ok, %{categories: categories, channels: channels}} =
      Communities.get_community(user, community.id)

    for cat <- Enum.sort_by(categories, & &1.position) do
      {cat.name,
       channels
       |> Enum.filter(&(&1.category_id == cat.id))
       |> Enum.sort_by(& &1.position)
       |> Enum.map(&{&1.kind, &1.name, &1.capacity})}
    end
  end

  test "without a template, the layout every community had" do
    owner = confirmed_user_fixture()
    {:ok, c} = Communities.create_community(owner, %{"name" => "Club"})

    assert [
             {"Text channels", [{"text", "general", nil}]},
             {"Voice channels", [{"voice", "General", cap}]}
           ] = layout_of(owner, c)

    assert is_integer(cap)
  end

  test "the gaming template: three text channels and squads of five" do
    owner = confirmed_user_fixture()
    {:ok, c} = Communities.create_community(owner, %{"name" => "Squad", "template" => "gaming"})

    assert [
             {"Text channels",
              [
                {"text", "general", nil},
                {"text", "looking-for-group", nil},
                {"text", "clips-and-screenshots", nil}
              ]},
             {"Voice channels",
              [{"voice", "Game room", _}, {"voice", "Squad 1", 5}, {"voice", "Squad 2", 5}]}
           ] = layout_of(owner, c)
  end

  test "every template is named in the owner's language" do
    owner = confirmed_user_fixture()
    {:ok, owner} = Nosilence.Profiles.set_locale(owner, "tr")

    for name <- Templates.names() do
      {:ok, c} = Communities.create_community(owner, %{"name" => name, "template" => name})
      [{text, [{"text", first, nil} | _]} | _] = layout_of(owner, c)
      assert text == "Metin kanalları"
      assert first == "genel"
    end
  end

  test "an unknown template is refused, and nothing is made" do
    owner = confirmed_user_fixture()

    assert {:error, %Ecto.Changeset{errors: [template: _]}} =
             Communities.create_community(owner, %{"name" => "X", "template" => "nope"})

    assert Communities.list_communities(owner) == []
  end

  test "the API takes the template" do
    owner = confirmed_user_fixture()

    conn =
      build_conn()
      |> put_req_header("content-type", "application/json")
      |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(owner))

    assert %{"community" => %{"id" => id}} =
             conn
             |> post("/api/communities", %{name: "Study", template: "study"})
             |> json_response(201)

    assert [{_, [_, {"text", "resources", nil}, _]}, {_, [{"voice", "Focus room", _}, _]}] =
             layout_of(owner, %{id: id})

    assert %{"errors" => %{"template" => _}} =
             conn
             |> post("/api/communities", %{name: "X", template: "nope"})
             |> json_response(422)
  end
end
