# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.AddMessageSearch do
  use Ecto.Migration

  @tables ["messages", "conversation_messages"]

  # Message search (ADR 0025). The words of each plain-text message, Turkish
  # letters folded (ı/İ/I to i, ş to s, ğ to g, ...), so "kisi" finds "kişiler"
  # and "istanbul" finds "İstanbul'da". A trigger keeps it right on every
  # insert and edit; end-to-end encrypted messages get none.
  def up do
    execute """
    CREATE FUNCTION nosilence_search_vector(content bytea, encryption text)
    RETURNS tsvector LANGUAGE sql STABLE AS $$
      SELECT CASE WHEN encryption = 'none' THEN
        to_tsvector('simple', lower(translate(convert_from(content, 'UTF8'),
          'İIıÇçĞğÖöŞşÜüÂâÎîÛû', 'iiiccggoossuuaaiiuu')))
      END
    $$
    """

    execute """
    CREATE FUNCTION nosilence_set_search() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      NEW.search := nosilence_search_vector(NEW.content, NEW.encryption);
      RETURN NEW;
    END
    $$
    """

    for table <- @tables do
      alter table(table) do
        add :search, :tsvector
      end

      execute "UPDATE #{table} SET search = nosilence_search_vector(content, encryption)"

      execute """
      CREATE TRIGGER #{table}_search BEFORE INSERT OR UPDATE OF content, encryption
      ON #{table} FOR EACH ROW EXECUTE FUNCTION nosilence_set_search()
      """

      create index(table, [:search], using: :gin)
    end
  end

  def down do
    for table <- @tables do
      execute "DROP TRIGGER #{table}_search ON #{table}"
      drop index(table, [:search])

      alter table(table) do
        remove :search
      end
    end

    execute "DROP FUNCTION nosilence_set_search()"
    execute "DROP FUNCTION nosilence_search_vector(bytea, text)"
  end
end
