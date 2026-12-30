# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Escrow do
  @moduledoc """
  The server's escrow key (ADR 0032). Account keys and message keys are also
  sealed to it, so a user who forgot their password, or a new member, gets
  their keys from the server at once. With it the server can read messages:
  text is encrypted, but not end to end. Turning the escrow off would make it
  end to end again (ADR 0029-0031), at the cost those ADRs describe.

  One 32-byte seed (configuration, never in the database) gives an X25519 key
  pair, to open what is sealed to the server, and an Ed25519 key pair, to sign
  what the server seals to members. Sealed boxes are the apps' format
  (`client/mls/src/seal.rs`): ephemeral X25519 public key (32), nonce (12),
  AES-256-GCM ciphertext and tag, with a key from HKDF-SHA256 over the shared
  secret (salt: ephemeral key then recipient key; info "nosilence sealed box v1").
  """

  @info "nosilence sealed box v1"
  @nonce 12
  @tag 16

  @doc "The escrow's public keys in the apps' account format: X25519 (32), then Ed25519 (32)."
  def public_key do
    {x_public, _} = x25519()
    {ed_public, _} = ed25519()
    x_public <> ed_public
  end

  @doc "Opens a box sealed to the escrow; `:error` if it was not, or was changed."
  def open(sealed, context) when is_binary(sealed) and byte_size(sealed) > 32 + @nonce + @tag do
    <<ephemeral::binary-32, nonce::binary-size(@nonce), rest::binary>> = sealed
    {x_public, x_secret} = x25519()
    shared = :crypto.compute_key(:ecdh, ephemeral, x_secret, :x25519)
    key = box_key(shared, ephemeral, x_public)
    body_size = byte_size(rest) - @tag
    <<body::binary-size(^body_size), tag::binary-size(@tag)>> = rest

    case :crypto.crypto_one_time_aead(:aes_256_gcm, key, nonce, body, context, tag, false) do
      plain when is_binary(plain) -> {:ok, plain}
      :error -> :error
    end
  rescue
    # Not a key at all (all zeros, say): the curve refuses it (ADR 0191).
    ErlangError -> :error
  end

  def open(_sealed, _context), do: :error

  @doc "Seals `plain` to an account (its public key: X25519 then Ed25519, 64 bytes)."
  def seal_to(<<recipient::binary-32, _ed::binary-32>>, plain, context) do
    {ephemeral, ephemeral_secret} = :crypto.generate_key(:ecdh, :x25519)
    shared = :crypto.compute_key(:ecdh, recipient, ephemeral_secret, :x25519)
    key = box_key(shared, ephemeral, recipient)
    nonce = :crypto.strong_rand_bytes(@nonce)

    {body, tag} =
      :crypto.crypto_one_time_aead(:aes_256_gcm, key, nonce, plain, context, true)

    ephemeral <> nonce <> body <> tag
  end

  @doc "Signs `message` with the escrow's Ed25519 key."
  def sign(message) do
    {_, ed_secret} = ed25519()
    :crypto.sign(:eddsa, :none, message, [ed_secret, :ed25519])
  end

  # HKDF-SHA256 (RFC 5869), one 32-byte block, as the apps derive it.
  defp box_key(shared, ephemeral, recipient) do
    prk = :crypto.mac(:hmac, :sha256, ephemeral <> recipient, shared)
    :crypto.mac(:hmac, :sha256, prk, @info <> <<1>>)
  end

  defp x25519 do
    secret = derive("nosilence escrow x25519")
    {public, _} = :crypto.generate_key(:ecdh, :x25519, secret)
    {public, secret}
  end

  defp ed25519 do
    seed = derive("nosilence escrow ed25519")
    :crypto.generate_key(:eddsa, :ed25519, seed)
  end

  defp derive(label), do: :crypto.mac(:hmac, :sha256, seed(), label)

  defp seed do
    case Base.decode64(Application.fetch_env!(:nosilence, __MODULE__)[:seed] || "") do
      {:ok, seed} when byte_size(seed) == 32 -> seed
      _ -> raise "Nosilence.Escrow :seed must be 32 bytes, Base64 (ESCROW_SEED)"
    end
  end
end
