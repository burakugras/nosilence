# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.AllowEncryptedMessages do
  use Ecto.Migration

  # The first messages migration allowed only plain text; "community" is the
  # encrypted kind (ADR 0030), always with the key version it was sealed with.
  def change do
    drop constraint(:messages, :messages_encryption, check: "encryption IN ('none')")

    create constraint(:messages, :messages_encryption,
             check:
               "encryption = 'none' OR (encryption = 'community' AND key_version IS NOT NULL)"
           )
  end
end
