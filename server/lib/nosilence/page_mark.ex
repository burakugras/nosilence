# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.PageMark do
  @moduledoc """
  Where the next page of a list starts (ADR 0214): the time and the id of the
  last row given, in one text the app hands back as it is. It needs no row: a
  mark that only named one led nowhere once that row was deleted.
  """

  def new(%DateTime{} = at, id), do: "#{DateTime.to_unix(at, :microsecond)}_#{id}"

  @doc "`{:ok, {at, id}}`, or `:error` for anything that is not a mark."
  def read(mark) when is_binary(mark) do
    with [us, id] <- String.split(mark, "_", parts: 2),
         {us, ""} <- Integer.parse(us),
         {:ok, at} <- DateTime.from_unix(us, :microsecond),
         {:ok, id} <- Ecto.UUID.cast(id) do
      {:ok, {at, id}}
    else
      _ -> :error
    end
  end

  def read(_mark), do: :error
end
