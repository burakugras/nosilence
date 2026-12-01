# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.EscrowTest do
  use ExUnit.Case, async: true

  alias Nosilence.Escrow

  test "opens what the apps seal to it (a box made by the WebAssembly module)" do
    # Sealed by client/mls (sealTo) to the test escrow key, context "nosilence test vector".
    sealed =
      Base.decode64!(
        "jHYwVMC4OO/aFARZBa1ySDcft/Sz/j1efBt0EolbzSRoC0M3lO+dm+ZRCUlQY36HoaKKB+MO8Tk0Jz+rdKzpiqSvfJ0CexH0bqViJWA="
      )

    assert {:ok, "sealed by the app"} = Escrow.open(sealed, "nosilence test vector")
    assert :error = Escrow.open(sealed, "another context")

    assert :error =
             Escrow.open(
               binary_part(sealed, 0, byte_size(sealed) - 1) <> "x",
               "nosilence test vector"
             )

    assert :error = Escrow.open("short", "x")
  end

  test "seals to an account and signs; only that account's key opens it" do
    # A stand-in account: an X25519 key pair (and any Ed25519 half).
    {public, secret} = :crypto.generate_key(:ecdh, :x25519)
    sealed = Escrow.seal_to(public <> :binary.copy(<<0>>, 32), "for you", "ctx")

    <<ephemeral::binary-32, nonce::binary-12, rest::binary>> = sealed
    shared = :crypto.compute_key(:ecdh, ephemeral, secret, :x25519)
    prk = :crypto.mac(:hmac, :sha256, ephemeral <> public, shared)
    key = :crypto.mac(:hmac, :sha256, prk, "nosilence sealed box v1" <> <<1>>)
    size = byte_size(rest) - 16
    <<body::binary-size(^size), tag::binary-16>> = rest

    assert "for you" =
             :crypto.crypto_one_time_aead(:aes_256_gcm, key, nonce, body, "ctx", tag, false)

    <<_x::binary-32, ed_public::binary-32>> = Escrow.public_key()
    assert :crypto.verify(:eddsa, :none, "message", Escrow.sign("message"), [ed_public, :ed25519])
    refute :crypto.verify(:eddsa, :none, "other", Escrow.sign("message"), [ed_public, :ed25519])
  end
end
