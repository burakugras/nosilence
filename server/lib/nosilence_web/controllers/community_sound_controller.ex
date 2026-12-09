# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.CommunitySoundController do
  @moduledoc "A community's own sound effects (ADR 0052, part 2)."
  use NosilenceWeb, :controller

  alias Nosilence.CommunitySounds

  action_fallback NosilenceWeb.FallbackController

  def index(conn, %{"id" => id}) do
    with {:ok, sound} <- CommunitySounds.list(conn.assigns.current_user, id),
         do: json(conn, %{sounds: sound, max: CommunitySounds.max_per_community()})
  end

  def create_upload(conn, %{"id" => id} = params) do
    with {:ok, sound_id, url} <-
           CommunitySounds.create_upload(conn.assigns.current_user, id, params["bytes"]) do
      conn |> put_status(:created) |> json(%{id: sound_id, upload_url: url})
    end
  end

  def finish(conn, %{"id" => id, "sound_id" => sound_id} = params) do
    with {:ok, sound} <- CommunitySounds.finish(conn.assigns.current_user, id, sound_id, params),
         do: json(conn, %{sound: sound})
  end

  def delete(conn, %{"id" => id, "sound_id" => sound_id}) do
    with :ok <- CommunitySounds.delete(conn.assigns.current_user, id, sound_id),
         do: send_resp(conn, :no_content, "")
  end
end
