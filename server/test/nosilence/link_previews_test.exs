# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.LinkPreviewsTest do
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures

  alias Nosilence.{Accounts, LinkPreviews}

  describe "which links" do
    test "only https on its default port, without user info" do
      assert {:ok, %URI{host: "example.com", path: "/"}} =
               LinkPreviews.check_url("https://example.com")

      for bad <- [
            "http://example.com/",
            "https://example.com:8443/",
            "https://user:pw@example.com/",
            "ftp://example.com/",
            "https:///nohost",
            "not a link",
            "https://example.com/" <> String.duplicate("a", 2_000),
            nil,
            42
          ],
          do: assert({:error, {:invalid, "url"}} = LinkPreviews.check_url(bad))
    end

    test "only public addresses" do
      for ip <- [
            {10, 1, 2, 3},
            {127, 0, 0, 1},
            {172, 16, 0, 1},
            {172, 31, 255, 255},
            {192, 168, 1, 1},
            {169, 254, 169, 254},
            {100, 64, 0, 1},
            {0, 0, 0, 0},
            {224, 0, 0, 1},
            {255, 255, 255, 255},
            {192, 0, 2, 1},
            {198, 18, 0, 1},
            {0, 0, 0, 0, 0, 0, 0, 1},
            {0, 0, 0, 0, 0, 0, 0, 0},
            {0xFC00, 0, 0, 0, 0, 0, 0, 1},
            {0xFE80, 0, 0, 0, 0, 0, 0, 1},
            {0, 0, 0, 0, 0, 0xFFFF, 0x7F00, 1},
            {0x2001, 0x0DB8, 0, 0, 0, 0, 0, 1},
            # 6to4 of 127.0.0.1, Teredo, site-local, discard, benchmarking
            {0x2002, 0x7F00, 0x0001, 0, 0, 0, 0, 1},
            {0x2001, 0, 0x4136, 0xE378, 0x8000, 0x63BF, 0x3FFF, 0xFDD2},
            {0xFEC0, 0, 0, 0, 0, 0, 0, 1},
            {0x0100, 0, 0, 0, 0, 0, 0, 1},
            {0x2001, 0x0002, 0, 0, 0, 0, 0, 1}
          ],
          do: refute(LinkPreviews.public?(ip), inspect(ip))

      for ip <- [
            {93, 184, 216, 34},
            {1, 1, 1, 1},
            {172, 32, 0, 1},
            {0x2606, 0x4700, 0, 0, 0, 0, 0, 1},
            {0x2001, 0x4860, 0x4860, 0, 0, 0, 0, 0x8888},
            {0x2001, 0x0002, 0x0001, 0, 0, 0, 0, 1}
          ],
          do: assert(LinkPreviews.public?(ip), inspect(ip))
    end

    test "pictures only as raster types: never SVG, HTML or anything else" do
      for type <- ~w(image/png image/jpeg image/gif image/webp),
          do: assert(LinkPreviews.acceptable?(:image, type), type)

      for type <- ["image/svg+xml", "text/html", "application/xhtml+xml", "text/xml", ""],
          do: refute(LinkPreviews.acceptable?(:image, type), type)
    end

    test "names and addresses of this machine and its network are refused" do
      user = confirmed_user_fixture()

      for url <- [
            "https://127.0.0.1/",
            "https://localhost/",
            "https://[::1]/",
            "https://10.0.0.1/"
          ],
          do: assert({:error, :preview_failed} = LinkPreviews.fetch(user, url, :page), url)
    end
  end

  test "the endpoints: refused links, and a pause when asked too often", %{conn: conn} do
    user = confirmed_user_fixture()

    authed =
      conn
      |> put_req_header("content-type", "application/json")
      |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))

    assert %{"error" => "No preview for this link."} =
             authed
             |> post(~p"/api/link-preview/page", %{url: "https://localhost/"})
             |> json_response(422)

    assert authed
           |> post(~p"/api/link-preview/image", %{url: "http://example.com/a.png"})
           |> json_response(422)

    for _ <- 1..20, do: post(authed, ~p"/api/link-preview/page", %{url: "https://127.0.0.1/"})

    assert authed
           |> post(~p"/api/link-preview/page", %{url: "https://127.0.0.1/"})
           |> response(429)
  end
end
