# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.Plugs.RemoteIp do
  @moduledoc """
  The client's address behind a reverse proxy (ADR 0149).

  Behind a proxy every request comes from the proxy's address: per-address
  rate limits (signing in, emails) would then count everyone together, and
  one person could lock everyone out. When a request comes from a trusted
  proxy, the address is taken from `X-Forwarded-For` instead: the right-most
  entry that is not itself a trusted proxy (the ones to its left were written
  by the client and may be anything).

  Trusted proxies are configuration (`config :nosilence, :trusted_proxies`, a
  list of addresses or CIDR ranges such as "10.0.0.0/8"); none by default, and
  then the header is never read, so a client cannot choose its own address.

  The traffic log (ADR 0009) needs the client's port as well, which proxies
  pass under no standard name: `config :nosilence, :client_port_header` names
  the header a trusted proxy sets (nginx: `proxy_set_header X-Client-Port
  $remote_port`).
  """
  @behaviour Plug

  import Bitwise

  @impl true
  def init(opts), do: opts

  @impl true
  def call(conn, _opts) do
    {ip, port} = client(conn.remote_ip, nil, conn.req_headers)
    conn = %{conn | remote_ip: ip}
    if port, do: Plug.Conn.put_private(conn, :client_port, port), else: conn
  end

  @doc """
  The client's `{address, port}` for a connection from `peer_ip` with
  `headers` (a list of `{name, value}`); `port` is nil when no trusted proxy
  passed one (then the connection's own port is the client's).
  """
  def client(peer_ip, peer_port, headers) do
    case Application.get_env(:nosilence, :trusted_proxies, []) |> Enum.map(&parse_range/1) do
      [] ->
        {peer_ip, peer_port}

      ranges ->
        if trusted?(peer_ip, ranges),
          do: forwarded(peer_ip, peer_port, headers, ranges),
          else: {peer_ip, peer_port}
    end
  end

  defp forwarded(peer_ip, peer_port, headers, ranges) do
    # Nearest first: the entry the proxy itself wrote is the right-most.
    entries =
      for({"x-forwarded-for", value} <- headers, do: String.split(value, ","))
      |> List.flatten()
      |> Enum.map(&parse_ip(String.trim(&1)))
      |> Enum.reverse()

    ip =
      Enum.reduce_while(entries, peer_ip, fn
        # An entry that is not an address: nothing to its left can be trusted.
        nil, last -> {:halt, last}
        ip, _ -> if trusted?(ip, ranges), do: {:cont, ip}, else: {:halt, ip}
      end)

    # The port the proxy passes is of the address it saw: the nearest entry.
    port =
      with name when is_binary(name) <- Application.get_env(:nosilence, :client_port_header),
           {_, value} <- List.keyfind(headers, String.downcase(name), 0),
           {port, ""} when port in 1..65_535 <- Integer.parse(String.trim(value)) do
        port
      else
        _ -> nil
      end

    cond do
      ip == peer_ip -> {ip, peer_port}
      entries != [] and hd(entries) == ip -> {ip, port}
      true -> {ip, nil}
    end
  end

  defp trusted?(ip, ranges), do: Enum.any?(ranges, &in_range?(ip, &1))

  defp parse_ip(text) do
    case :inet.parse_strict_address(String.to_charlist(text)) do
      {:ok, ip} -> ip
      _ -> nil
    end
  end

  @doc false
  def parse_range(text) do
    {address, bits} =
      case String.split(text, "/") do
        [address, bits] -> {address, String.to_integer(bits)}
        [address] -> {address, nil}
      end

    ip = parse_ip(address) || raise ArgumentError, "trusted proxy not an address: #{text}"
    size = tuple_size(ip) * if(tuple_size(ip) == 4, do: 8, else: 16)
    {to_integer(ip), size, bits || size}
  end

  defp in_range?(ip, {base, size, bits}) do
    ip_size = tuple_size(ip) * if(tuple_size(ip) == 4, do: 8, else: 16)
    shift = size - bits
    ip_size == size and to_integer(ip) >>> shift == base >>> shift
  end

  defp to_integer({_, _, _, _} = ip),
    do: ip |> Tuple.to_list() |> Enum.reduce(0, &(&2 <<< 8 ||| &1))

  defp to_integer(ip), do: ip |> Tuple.to_list() |> Enum.reduce(0, &(&2 <<< 16 ||| &1))
end
