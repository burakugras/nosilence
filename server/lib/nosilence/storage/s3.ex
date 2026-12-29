# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Storage.S3 do
  @moduledoc """
  S3 with AWS Signature Version 4 query signing (presigned links), path-style
  (`endpoint/bucket/key`). The server's own requests (size, delete, creating
  the bucket) use short presigned links too, so one signing path serves all.
  """
  @behaviour Nosilence.Storage

  @upload_seconds 600
  @download_seconds 3600

  defp config, do: Application.fetch_env!(:nosilence, Nosilence.Storage)

  @impl true
  def upload_url(key, bytes),
    do: presign("PUT", object_path(key), @upload_seconds, %{"content-length" => "#{bytes}"})

  @impl true
  def download_url(key), do: presign("GET", object_path(key), @download_seconds)

  @impl true
  def size(key) do
    case request(:head, object_path(key)) do
      {:ok, %{status: 200} = resp} ->
        {:ok,
         resp
         |> Req.Response.get_header("content-length")
         |> List.first("0")
         |> String.to_integer()}

      {:ok, %{status: status}} ->
        {:error, status}

      {:error, error} ->
        {:error, error}
    end
  end

  @impl true
  def delete(key) do
    case request(:delete, object_path(key)) do
      {:ok, %{status: status}} when status in [200, 204, 404] -> :ok
      {:ok, %{status: status}} -> {:error, status}
      {:error, error} -> {:error, error}
    end
  end

  @doc "Creates the bucket if it is not there (development start-up)."
  def ensure_bucket do
    path = "/" <> config()[:bucket]

    with {:ok, %{status: status}} when status in 200..299 or status == 409 <-
           request(:put, path) do
      :ok
    end
  end

  # Short waits: someone's request may be waiting for this one.
  defp request(method, path) do
    Req.request(
      method: method,
      url: presign(method |> Atom.to_string() |> String.upcase(), path, 60),
      retry: false,
      connect_options: [timeout: 3_000],
      receive_timeout: 5_000
    )
  end

  defp object_path(key), do: "/#{config()[:bucket]}/#{key}"

  defp presign(method, path, expires, headers \\ %{}) do
    c = config()
    uri = URI.parse(c[:endpoint])
    host = if uri.port in [80, 443, nil], do: uri.host, else: "#{uri.host}:#{uri.port}"
    query = sign(method, host, path, expires, headers, c, DateTime.utc_now())
    "#{uri.scheme}://#{host}#{encode_path(path)}?#{query}"
  end

  @doc false
  # The signed query string (tested against AWS's documented example).
  def sign(method, host, path, expires, headers, c, now) do
    amz_date = Calendar.strftime(now, "%Y%m%dT%H%M%SZ")
    date = String.slice(amz_date, 0, 8)
    scope = "#{date}/#{c[:region]}/s3/aws4_request"
    headers = Map.put(headers, "host", host)
    signed_headers = headers |> Map.keys() |> Enum.sort() |> Enum.join(";")

    params =
      [
        {"X-Amz-Algorithm", "AWS4-HMAC-SHA256"},
        {"X-Amz-Credential", "#{c[:access_key]}/#{scope}"},
        {"X-Amz-Date", amz_date},
        {"X-Amz-Expires", "#{expires}"},
        {"X-Amz-SignedHeaders", signed_headers}
      ]

    query = canonical_query(params)

    canonical_headers =
      headers |> Enum.sort() |> Enum.map_join(fn {k, v} -> "#{k}:#{String.trim(v)}\n" end)

    canonical_request =
      Enum.join(
        [method, encode_path(path), query, canonical_headers, signed_headers, "UNSIGNED-PAYLOAD"],
        "\n"
      )

    string_to_sign =
      Enum.join(["AWS4-HMAC-SHA256", amz_date, scope, hex(sha256(canonical_request))], "\n")

    key =
      ("AWS4" <> c[:secret_key])
      |> hmac(date)
      |> hmac(c[:region])
      |> hmac("s3")
      |> hmac("aws4_request")

    query <> "&X-Amz-Signature=" <> hex(hmac(key, string_to_sign))
  end

  defp canonical_query(params),
    do:
      params
      |> Enum.map(fn {k, v} -> "#{encode(k)}=#{encode(v)}" end)
      |> Enum.sort()
      |> Enum.join("&")

  defp encode_path(path), do: path |> String.split("/") |> Enum.map_join("/", &encode/1)
  defp encode(s), do: URI.encode(s, &URI.char_unreserved?/1)
  defp sha256(s), do: :crypto.hash(:sha256, s)
  defp hmac(key, s), do: :crypto.mac(:hmac, :sha256, key, s)
  defp hex(b), do: Base.encode16(b, case: :lower)
end
