# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.SealedParams do
  @moduledoc """
  What an end-to-end encrypted message carries in a request (ADR 0030, 0031):
  the ciphertext in Base64, its key version, the blind index, and what the
  server must act on (mentions, the reply target, file ids).
  """

  @doc "The ciphertext's bytes, or nil when it is missing or not Base64."
  def ciphertext(%{"ciphertext" => b64}) when is_binary(b64) do
    case Base.decode64(b64) do
      {:ok, bytes} -> bytes
      :error -> nil
    end
  end

  def ciphertext(_params), do: nil

  @doc "The rest of the message's fields."
  def params(params),
    do:
      Map.take(params, [
        "key_version",
        "search_tokens",
        "mentions",
        "mention",
        "reply_to",
        "attachments",
        "poll",
        "thread",
        "client_id"
      ])
end
