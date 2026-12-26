# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.Plugs.RemoteIpTest do
  # Changes the application environment: on its own.
  use ExUnit.Case, async: false

  alias NosilenceWeb.Plugs.RemoteIp

  @proxy {10, 0, 0, 5}

  setup do
    on_exit(fn ->
      Application.delete_env(:nosilence, :trusted_proxies)
      Application.delete_env(:nosilence, :client_port_header)
    end)
  end

  defp trust(ranges, port_header \\ nil) do
    Application.put_env(:nosilence, :trusted_proxies, ranges)
    if port_header, do: Application.put_env(:nosilence, :client_port_header, port_header)
  end

  defp xff(value), do: [{"x-forwarded-for", value}]

  test "no trusted proxy: the header is never read, whoever sends it" do
    assert RemoteIp.client({203, 0, 113, 9}, 5000, xff("1.2.3.4")) == {{203, 0, 113, 9}, 5000}
  end

  test "from a trusted proxy: the right-most address that is not a trusted proxy" do
    trust(["10.0.0.0/8"])
    assert {{198, 51, 100, 7}, nil} = RemoteIp.client(@proxy, 443, xff("198.51.100.7"))

    # What the client wrote to the left is not believed.
    assert {{198, 51, 100, 7}, _} = RemoteIp.client(@proxy, 443, xff("6.6.6.6, 198.51.100.7"))

    # Several trusted hops: past them all.
    assert {{198, 51, 100, 7}, _} =
             RemoteIp.client(@proxy, 443, xff("6.6.6.6, 198.51.100.7, 10.1.1.1"))

    # Several headers count as one list, in order.
    headers = [{"x-forwarded-for", "6.6.6.6"}, {"x-forwarded-for", "198.51.100.7"}]
    assert {{198, 51, 100, 7}, _} = RemoteIp.client(@proxy, 443, headers)
  end

  test "not from a trusted proxy: the connection's own address" do
    trust(["10.0.0.0/8"])
    assert RemoteIp.client({203, 0, 113, 9}, 5000, xff("1.2.3.4")) == {{203, 0, 113, 9}, 5000}
  end

  test "an entry that is not an address stops the walk; no header keeps the proxy's" do
    trust(["10.0.0.0/8"])
    assert {@proxy, 443} = RemoteIp.client(@proxy, 443, xff("garbage"))
    assert {{198, 51, 100, 7}, _} = RemoteIp.client(@proxy, 443, xff("x, 198.51.100.7"))
    assert {@proxy, 443} = RemoteIp.client(@proxy, 443, [])
  end

  test "IPv6 proxies and clients, single addresses as ranges" do
    trust(["fd00::/8", "192.0.2.1"])

    assert {{0x2001, 0xDB9, 0, 0, 0, 0, 0, 1}, _} =
             RemoteIp.client({0xFD00, 0, 0, 0, 0, 0, 0, 1}, 443, xff("2001:db9::1"))

    assert {{198, 51, 100, 7}, _} = RemoteIp.client({192, 0, 2, 1}, 443, xff("198.51.100.7"))
    # The next address is not the trusted one.
    assert {{192, 0, 2, 2}, 443} = RemoteIp.client({192, 0, 2, 2}, 443, xff("198.51.100.7"))
  end

  test "the client's port, from the header the proxy sets, for the address it saw" do
    trust(["10.0.0.0/8"], "X-Client-Port")
    headers = xff("198.51.100.7") ++ [{"x-client-port", "51234"}]
    assert RemoteIp.client(@proxy, 443, headers) == {{198, 51, 100, 7}, 51_234}

    # Past a second proxy the port is that proxy's: none.
    headers = xff("198.51.100.7, 10.1.1.1") ++ [{"x-client-port", "51234"}]
    assert RemoteIp.client(@proxy, 443, headers) == {{198, 51, 100, 7}, nil}

    for bad <- ["0", "70000", "12ab", ""] do
      headers = xff("198.51.100.7") ++ [{"x-client-port", bad}]
      assert RemoteIp.client(@proxy, 443, headers) == {{198, 51, 100, 7}, nil}, bad
    end
  end

  test "the plug sets the connection's address and the client's port" do
    trust(["10.0.0.0/8"], "x-client-port")

    conn =
      Plug.Test.conn(:get, "/")
      |> Map.put(:remote_ip, @proxy)
      |> Plug.Conn.put_req_header("x-forwarded-for", "198.51.100.7")
      |> Plug.Conn.put_req_header("x-client-port", "40000")
      |> RemoteIp.call([])

    assert conn.remote_ip == {198, 51, 100, 7}
    assert conn.private[:client_port] == 40_000
  end

  test "a trusted proxy that is not an address is refused at once" do
    assert_raise ArgumentError, fn -> RemoteIp.parse_range("proxy.example") end
  end
end
