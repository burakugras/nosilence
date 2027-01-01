# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.AttackSurfaceTest do
  # Changes the rate limit rules for a moment: not async.
  use NosilenceWeb.ConnCase, async: false

  # ADR 0149: what the endpoint takes and what it answers with.

  defp json_conn(ip) do
    %{build_conn() | remote_ip: ip} |> put_req_header("content-type", "application/json")
  end

  defp unique_ip do
    n = System.unique_integer([:positive])
    {10, rem(div(n, 65_536), 256), rem(div(n, 256), 256), rem(n, 256)}
  end

  describe "links from emails and sign-in hand-offs, per IP address" do
    setup do
      rules = Application.fetch_env!(:nosilence, Nosilence.RateLimit)

      Application.put_env(
        :nosilence,
        Nosilence.RateLimit,
        Keyword.put(rules, :token_ip, limit: 3, window: 60_000)
      )

      on_exit(fn -> Application.put_env(:nosilence, Nosilence.RateLimit, rules) end)
    end

    for {name, path, body} <- [
          {"email confirmation", "/api/accounts/confirm", %{token: "nope"}},
          {"confirmation check", "/api/accounts/confirm/check", %{token: "nope"}},
          {"password reset", "/api/accounts/password-reset/confirm",
           %{token: "nope", password: "x"}},
          {"two-factor recovery confirmation", "/api/two-factor-recovery/confirm",
           %{token: "nope"}},
          {"two-factor recovery cancel", "/api/two-factor-recovery/cancel", %{token: "nope"}},
          {"two-factor recovery finish", "/api/session/two-factor/recover", %{ticket: "nope"}},
          {"desktop sign-in exchange", "/api/auth/desktop/exchange",
           %{code: "nope", verifier: "nope"}},
          {"desktop Google sign-up", "/api/auth/desktop/complete-signup", %{code: "nope"}},
          {"Google sign-up completion", "/api/auth/google/signup", %{}}
        ] do
      test "#{name}: three wrong tokens, then 429; another address is not held" do
        [ip, other_ip] = for _ <- 1..2, do: unique_ip()

        for _ <- 1..3 do
          refute json_conn(ip)
                 |> post(unquote(path), unquote(Macro.escape(body)))
                 |> Map.get(:status) == 429
        end

        conn = json_conn(ip) |> post(unquote(path), unquote(Macro.escape(body)))
        assert conn.status == 429
        assert [_] = get_resp_header(conn, "retry-after")

        other = json_conn(other_ip) |> post(unquote(path), unquote(Macro.escape(body)))
        refute other.status == 429
      end
    end
  end

  describe "request bodies" do
    test "multipart and form bodies are refused unparsed" do
      multipart =
        build_conn()
        |> put_req_header("content-type", "multipart/form-data; boundary=x")
        |> post(
          "/api/session",
          "--x\r\nContent-Disposition: form-data; name=\"email\"\r\n\r\na\r\n--x--\r\n"
        )

      assert multipart.status == 415
      assert multipart.body_params == %Plug.Conn.Unfetched{aspect: :body_params}

      form =
        build_conn()
        |> put_req_header("content-type", "application/x-www-form-urlencoded")
        |> post("/api/session", "email=a&password=b")

      assert form.status == 415
      assert form.body_params == %Plug.Conn.Unfetched{aspect: :body_params}
    end

    test "a JSON body over the configured size is refused" do
      conn =
        build_conn()
        |> put_req_header("content-type", "application/json")

      big = ~s({"email":") <> String.duplicate("a", 8_000_001) <> ~s("})

      assert_raise Plug.Parsers.RequestTooLargeError, fn -> post(conn, "/api/session", big) end
    end
  end

  describe "the gateway connection" do
    # Sobelow's Config.CSWH is ignored (ADR 0150): this test holds it instead.
    test "checks the Origin with allowed_origin?/1, and has no long-polling" do
      assert [{"/socket", NosilenceWeb.Gateway.Socket, opts}] =
               NosilenceWeb.Endpoint.__sockets__()

      assert opts[:websocket][:check_origin] == {NosilenceWeb.Endpoint, :allowed_origin?, []}
      assert opts[:longpoll] == false
    end
  end

  describe "response headers" do
    test "every answer says: run nothing, frame nowhere, sniff nothing, send no referrer" do
      for conn <- [
            get(build_conn(), "/api/me"),
            json_conn({127, 0, 0, 1}) |> post("/api/session", %{email: "a@b.c", password: "x"}),
            get(build_conn(), "/api/nothing-here")
          ] do
        assert get_resp_header(conn, "content-security-policy") ==
                 ["default-src 'none'; frame-ancestors 'none'; sandbox"]

        assert get_resp_header(conn, "x-content-type-options") == ["nosniff"]
        assert get_resp_header(conn, "x-frame-options") == ["DENY"]
        assert get_resp_header(conn, "referrer-policy") == ["no-referrer"]
      end
    end
  end
end
