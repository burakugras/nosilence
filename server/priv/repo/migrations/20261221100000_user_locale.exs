# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.UserLocale do
  use Ecto.Migration

  # The account's language (ADR 0084): en, de, tr or ru; nil until chosen or
  # guessed, when the app follows the device.
  def change do
    alter table(:users) do
      add :locale, :string
    end
  end
end
