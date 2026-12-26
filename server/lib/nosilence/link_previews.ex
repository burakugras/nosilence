# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.LinkPreviews do
  @moduledoc """
  Fetching for link previews (ADR 0041) for the web app, which a browser
  cannot do itself. The sender's app asks for a page (only its start) or a
  picture; it reads the card from it, and seals it into the message. Readers
  never touch the site, and nothing here keeps or logs the link.

  Only `https` to public addresses: the host is resolved here and every
  address checked before connecting to exactly that address, so a link cannot
  reach this server's own network (also not by changing its DNS between the
  check and the connection). At most 3 redirects, each checked the same way.
  """

  @max_redirects 3
  @timeout 5_000
  # Some pages put their card's tags late (YouTube's start near 830 KB):
  # read up to 2 MB, and stop once the head has ended.
  @page_bytes 2 * 1024 * 1024
  @image_bytes 3 * 1024 * 1024
  @image_types ~w(image/png image/jpeg image/gif image/webp)
  @max_url 2_000

  @doc """
  Fetches `url` as `kind` (`:page` or `:image`) for `user`. `{:ok, %{url:
  final_url, type: content_type, body: bytes}}` (a page cut after its head
  or at 2 MB), or
  `{:error, reason}`.
  """
  def fetch(user, url, kind) when kind in [:page, :image] do
    with :ok <- allowed(user),
         {:ok, uri} <- check_url(url) do
      deadline = System.monotonic_time(:millisecond) + 2 * @timeout
      follow(uri, kind, @max_redirects, deadline)
    end
  end

  defp allowed(user) do
    case Nosilence.RateLimit.hit(:link_preview, user.id) do
      :ok -> :ok
      {:error, :rate_limited, ms} -> {:error, :rate_limited, :link_preview, ms}
    end
  end

  @doc "An `https` link without user info, on the default port: `{:ok, uri}`."
  def check_url(url) when is_binary(url) and byte_size(url) <= @max_url do
    case URI.new(url) do
      {:ok, %URI{scheme: "https", host: host, userinfo: nil, port: 443} = uri}
      when is_binary(host) and host != "" ->
        {:ok, %{uri | path: uri.path || "/"}}

      _ ->
        {:error, {:invalid, "url"}}
    end
  end

  def check_url(_), do: {:error, {:invalid, "url"}}

  defp follow(_uri, _kind, -1, _deadline), do: {:error, :preview_failed}

  defp follow(uri, kind, hops, deadline) do
    with {:ok, ip} <- public_address(uri.host),
         {:ok, status, headers, body} <- get(ip, uri, kind, deadline) do
      cond do
        status in [301, 302, 303, 307, 308] ->
          with [location | _] <- for({"location", l} <- headers, do: l),
               {:ok, next} <- check_url(URI.merge(uri, location) |> URI.to_string()) do
            follow(next, kind, hops - 1, deadline)
          else
            _ -> {:error, :preview_failed}
          end

        status == 200 ->
          type = content_type(headers)

          if acceptable?(kind, type),
            do: {:ok, %{url: URI.to_string(uri), type: type, body: body}},
            else: {:error, :preview_failed}

        true ->
          {:error, :preview_failed}
      end
    end
  end

  @doc """
  Whether a fetched type is kept: pages as HTML, pictures only as the raster
  types (never SVG or HTML), since a picture is sent back with its type.
  """
  def acceptable?(:page, type), do: type in ["text/html", "application/xhtml+xml"]
  def acceptable?(:image, type), do: type in @image_types

  defp content_type(headers) do
    case for {"content-type", v} <- headers, do: v do
      [v | _] -> v |> String.split(";") |> hd() |> String.trim() |> String.downcase()
      [] -> ""
    end
  end

  @doc "The host's first address, if every address it has is public."
  def public_address(host) do
    case :inet.parse_address(String.to_charlist(host)) do
      {:ok, ip} ->
        if public?(ip), do: {:ok, ip}, else: {:error, :preview_failed}

      {:error, _} ->
        name = String.to_charlist(host)
        v4 = ok_list(:inet.getaddrs(name, :inet))
        v6 = ok_list(:inet.getaddrs(name, :inet6))

        case v4 ++ v6 do
          [] ->
            {:error, :preview_failed}

          ips ->
            if Enum.all?(ips, &public?/1), do: {:ok, hd(ips)}, else: {:error, :preview_failed}
        end
    end
  end

  defp ok_list({:ok, list}), do: list
  defp ok_list(_), do: []

  @doc "Whether an address is on the public internet (not private, local or reserved)."
  def public?({a, b, c, _}) do
    not (a in [0, 10, 127] or a >= 224 or
           (a == 100 and b in 64..127) or
           (a == 169 and b == 254) or
           (a == 172 and b in 16..31) or
           (a == 192 and b == 168) or
           (a == 192 and b == 0 and c in [0, 2]) or
           (a == 198 and b in 18..19) or
           (a == 198 and b == 51 and c == 100) or
           (a == 203 and b == 0 and c == 113))
  end

  def public?({0, 0, 0, 0, 0, 0xFFFF, hi, lo}),
    do: public?({div(hi, 256), rem(hi, 256), div(lo, 256), rem(lo, 256)})

  # Tunnels (6to4, Teredo) carry an IPv4 address that may be private; the
  # site-local and discard ranges are not on the internet (ADR 0149).
  def public?({a, b, c, d, _, _, _, _} = ip) when tuple_size(ip) == 8 do
    not (ip == {0, 0, 0, 0, 0, 0, 0, 0} or ip == {0, 0, 0, 0, 0, 0, 0, 1} or
           Bitwise.band(a, 0xFE00) == 0xFC00 or
           Bitwise.band(a, 0xFFC0) == 0xFE80 or
           Bitwise.band(a, 0xFFC0) == 0xFEC0 or
           Bitwise.band(a, 0xFF00) == 0xFF00 or
           (a == 0x2001 and b == 0x0DB8) or
           (a == 0x2001 and b == 0x0000) or
           (a == 0x2001 and b == 0x0002 and c == 0) or
           a == 0x2002 or
           (a == 0x0064 and b == 0xFF9B) or
           (a == 0x0100 and b == 0 and c == 0 and d == 0) or
           a == 0)
  end

  # One request to exactly `ip`, named as the link's host for TLS and Host.
  defp get(ip, uri, kind, deadline) do
    limit = if kind == :page, do: @page_bytes, else: @image_bytes
    path = uri.path <> if(uri.query, do: "?" <> uri.query, else: "")

    accept =
      if kind == :page, do: "text/html,application/xhtml+xml", else: Enum.join(@image_types, ",")

    with {:ok, conn} <-
           Mint.HTTP.connect(:https, ip, 443,
             hostname: uri.host,
             protocols: [:http1],
             mode: :passive,
             transport_opts: [timeout: @timeout]
           ),
         {:ok, conn, ref} <-
           Mint.HTTP.request(
             conn,
             "GET",
             path,
             [
               {"host", uri.host},
               {"user-agent", "Mozilla/5.0 (compatible; Nosilence link preview)"},
               {"accept", accept}
             ],
             nil
           ) do
      receive_all(
        conn,
        ref,
        %{status: nil, headers: [], body: [], size: 0},
        limit,
        kind,
        deadline
      )
    else
      _ -> {:error, :preview_failed}
    end
  end

  defp receive_all(conn, ref, acc, limit, kind, deadline) do
    left = deadline - System.monotonic_time(:millisecond)

    if left <= 0 do
      Mint.HTTP.close(conn)
      {:error, :preview_failed}
    else
      case Mint.HTTP.recv(conn, 0, min(left, @timeout)) do
        {:ok, conn, responses} ->
          case collect(responses, ref, acc, limit, kind) do
            {:done, acc} ->
              Mint.HTTP.close(conn)
              {:ok, acc.status, acc.headers, IO.iodata_to_binary(Enum.reverse(acc.body))}

            {:more, acc} ->
              receive_all(conn, ref, acc, limit, kind, deadline)

            :too_big ->
              Mint.HTTP.close(conn)
              {:error, :preview_failed}
          end

        {:error, conn, _reason, _} ->
          Mint.HTTP.close(conn)
          {:error, :preview_failed}
      end
    end
  end

  defp collect([], _ref, acc, _limit, _kind), do: {:more, acc}

  defp collect([response | rest], ref, acc, limit, kind) do
    case response do
      {:status, ^ref, status} ->
        collect(rest, ref, %{acc | status: status}, limit, kind)

      {:headers, ^ref, headers} ->
        headers = for {k, v} <- headers, do: {String.downcase(k), v}
        acc = %{acc | headers: acc.headers ++ headers}
        # A redirect needs no body.
        if acc.status in 300..399, do: {:done, acc}, else: collect(rest, ref, acc, limit, kind)

      {:data, ^ref, data} ->
        size = acc.size + byte_size(data)

        cond do
          kind == :page and size <= limit and head_ended?(data) ->
            {:done, %{acc | body: [data | acc.body], size: size}}

          size <= limit ->
            collect(rest, ref, %{acc | body: [data | acc.body], size: size}, limit, kind)

          # A page's start is enough; a picture must be whole.
          kind == :page ->
            {:done, %{acc | body: [binary_part(data, 0, limit - acc.size) | acc.body]}}

          true ->
            :too_big
        end

      {:done, ^ref} ->
        {:done, acc}

      _ ->
        collect(rest, ref, acc, limit, kind)
    end
  end

  # The card's tags are all in the head (a tag split across two pieces only
  # reads on, to the limit).
  defp head_ended?(data), do: :binary.match(data, ["</head>", "</HEAD>"]) != :nomatch
end
