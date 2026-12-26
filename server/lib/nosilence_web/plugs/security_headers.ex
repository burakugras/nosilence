# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.Plugs.SecurityHeaders do
  @moduledoc """
  Headers on every response of the server (ADR 0149). The server answers
  JSON, pictures, and the start of pages fetched for link previews; none of
  it is meant to be opened as a page. So whatever a browser is made to open
  from here runs nothing, loads nothing, is framed nowhere and is not taken
  for another type:

    * `content-security-policy: default-src 'none'; frame-ancestors 'none'; sandbox`
    * `x-content-type-options: nosniff`
    * `x-frame-options: DENY` (older browsers' `frame-ancestors`)
    * `referrer-policy: no-referrer`

  A controller may set its own policy over this one.
  """
  @behaviour Plug

  import Plug.Conn

  @headers [
    {"content-security-policy", "default-src 'none'; frame-ancestors 'none'; sandbox"},
    {"x-content-type-options", "nosniff"},
    {"x-frame-options", "DENY"},
    {"referrer-policy", "no-referrer"}
  ]

  @impl true
  def init(opts), do: opts

  @impl true
  def call(conn, _opts), do: merge_resp_headers(conn, @headers)
end
