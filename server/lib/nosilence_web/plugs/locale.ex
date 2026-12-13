# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.Plugs.Locale do
  @moduledoc """
  Picks the language of the server's words for this request (ADR 0084): the
  app sends the one it shows in `Accept-Language`; without a language we
  speak there, the account's own, else English.
  """
  @behaviour Plug

  alias Nosilence.Accounts.User

  @impl true
  def init(opts), do: opts

  @impl true
  def call(conn, _opts) do
    Gettext.put_locale(NosilenceWeb.Gettext, pick(conn))
    conn
  end

  defp pick(conn) do
    from_header(Plug.Conn.get_req_header(conn, "accept-language")) ||
      account(conn.assigns[:current_user]) || "en"
  end

  defp from_header([value | _]) do
    value
    |> String.split(",")
    |> Enum.map(&(&1 |> String.split(";") |> hd() |> String.trim() |> String.downcase()))
    |> Enum.map(&(&1 |> String.split("-") |> hd()))
    |> Enum.find(&(&1 in User.locales()))
  end

  defp from_header([]), do: nil

  defp account(%User{locale: locale}) when is_binary(locale), do: locale
  defp account(_), do: nil
end
