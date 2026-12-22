# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.LocaleTest do
  @moduledoc "The server's words in the user's language (ADR 0084)."
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.Accounts

  defp json_conn, do: build_conn() |> put_req_header("content-type", "application/json")

  defp authed(user) do
    json_conn()
    |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))
  end

  test "errors follow the app's language in Accept-Language" do
    user = confirmed_user_fixture()

    conn =
      json_conn()
      |> put_req_header("accept-language", "tr")
      |> post(~p"/api/session", %{email: user.email, password: "wrong"})

    assert %{"error" => "E-posta ya da parola yanlış."} = json_response(conn, 401)

    conn =
      json_conn()
      |> put_req_header("accept-language", "fr-FR,de;q=0.8")
      |> post(~p"/api/session", %{email: user.email, password: "wrong"})

    assert %{"error" => "Falsche E-Mail-Adresse oder falsches Passwort."} =
             json_response(conn, 401)
  end

  test "without a language we speak in the header, the account's, else English" do
    user = confirmed_user_fixture(%{"locale" => "ru"})

    conn = authed(user) |> put(~p"/api/me/locale", %{locale: "xx"})

    assert %{"errors" => %{"locale" => ["этот язык не поддерживается"]}} =
             json_response(conn, 422)

    conn = json_conn() |> post(~p"/api/session", %{email: user.email, password: "wrong"})
    assert %{"error" => "Wrong email or password."} = json_response(conn, 401)
  end

  test "changeset messages with a count are translated with their plural" do
    user = confirmed_user_fixture()

    conn =
      authed(user)
      |> put_req_header("accept-language", "tr")
      |> post(~p"/api/communities", %{name: String.duplicate("a", 200)})

    assert %{"errors" => %{"name" => [message]}} = json_response(conn, 422)
    assert message =~ ~r/^en çok \d+ karakter olmalı$/
  end

  test "emails go out in the account's language" do
    user_fixture(%{"locale" => "de", "display_name" => "Lena"})

    assert_received {:email, %Swoosh.Email{subject: subject, text_body: body}}
    assert subject == "Bestätige dein Nosilence-Konto"
    assert body =~ "Hallo Lena,"
  end

  test "a new community's starting categories and channels are in the owner's language" do
    owner = confirmed_user_fixture(%{"locale" => "tr"})
    %{community: community} = community_fixture(owner)

    {:ok, %{channels: channels, categories: categories}} =
      Nosilence.Communities.get_community(owner, community.id)

    assert Enum.map(channels, & &1.name) |> Enum.sort() == ["Genel", "genel"]
    assert Enum.map(categories, & &1.name) |> Enum.sort() == ["Metin kanalları", "Ses kanalları"]
  end

  # A translation that drops or renames a %{binding} would fail at runtime.
  test "every language has every message, with the same bindings" do
    root = Application.app_dir(:nosilence, "priv/gettext")

    for domain <- ~w(default errors), locale <- ~w(de tr ru) do
      po = Expo.PO.parse_file!(Path.join([root, locale, "LC_MESSAGES", "#{domain}.po"]))

      for message <- po.messages do
        {id, strings} =
          case message do
            %Expo.Message.Singular{msgid: id, msgstr: str} -> {id, [str]}
            %Expo.Message.Plural{msgid: id, msgstr: forms} -> {id, Map.values(forms)}
          end

        id = IO.iodata_to_binary(id)
        bindings = fn s -> Regex.scan(~r/%{(\w+)}/, s) |> Enum.map(&tl/1) |> Enum.sort() end

        for s <- strings, s = IO.iodata_to_binary(s) do
          assert s != "", "#{locale}/#{domain}: no translation for #{inspect(id)}"
          # A plural form may leave out %{count} (Turkish "one" says the number in words).
          expected = bindings.(id)

          assert Enum.uniq(bindings.(s)) -- [["count"]] == Enum.uniq(expected) -- [["count"]],
                 "#{locale}/#{domain}: bindings differ in #{inspect(id)}"
        end
      end
    end
  end
end
