# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Accounts.TOTP do
  @moduledoc """
  Time-based one-time codes (RFC 6238, the codes authenticator apps show):
  HMAC-SHA1 over the 30-second time step, six digits.

  A code is accepted for the current step and one step either side (clock
  drift), but never for a step at or before the last one accepted, so a code
  someone watched being typed cannot be used again.
  """

  @period 30
  @digits 6
  @secret_bytes 20

  @doc "A new random secret (160 bits, as RFC 4226 recommends)."
  def new_secret, do: :crypto.strong_rand_bytes(@secret_bytes)

  @doc "The secret as authenticator apps take it when typed in: Base32, no padding."
  def encode(secret), do: Base.encode32(secret, padding: false)

  @doc "The `otpauth://` link a QR code carries."
  def uri(secret, account) do
    label = URI.encode("Nosilence:" <> account, &URI.char_unreserved?/1)

    query =
      URI.encode_query(%{
        "secret" => encode(secret),
        "issuer" => "Nosilence",
        "algorithm" => "SHA1",
        "digits" => @digits,
        "period" => @period
      })

    "otpauth://totp/#{label}?#{query}"
  end

  @doc "The time step of a moment (Unix seconds)."
  def step(unix \\ System.os_time(:second)), do: div(unix, @period)

  @doc "The code for a time step."
  def code(secret, step) do
    hmac = :crypto.mac(:hmac, :sha, secret, <<step::unsigned-big-integer-size(64)>>)
    offset = :binary.at(hmac, byte_size(hmac) - 1) |> Bitwise.band(0x0F)
    <<_::binary-size(^offset), number::unsigned-big-integer-size(32), _::binary>> = hmac

    number
    |> Bitwise.band(0x7FFFFFFF)
    |> rem(Integer.pow(10, @digits))
    |> Integer.to_string()
    |> String.pad_leading(@digits, "0")
  end

  @doc """
  `{:ok, step}` with the step the code matched, if it is valid now and newer
  than `last_step`; otherwise `:error`.
  """
  def verify(secret, code, last_step, now \\ System.os_time(:second))

  def verify(secret, code, last_step, now) when is_binary(secret) and is_binary(code) do
    code = String.replace(code, ~r/\s/, "")
    current = step(now)

    if String.match?(code, ~r/\A\d{#{@digits}}\z/) do
      (current - 1)..(current + 1)
      |> Enum.find(fn s ->
        (is_nil(last_step) or s > last_step) and Plug.Crypto.secure_compare(code(secret, s), code)
      end)
      |> case do
        nil -> :error
        s -> {:ok, s}
      end
    else
      :error
    end
  end

  def verify(_secret, _code, _last_step, _now), do: :error
end
