# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.UserJSON do
  @moduledoc "The signed-in user as the client sees it."

  def user(user) do
    %{
      id: user.id,
      email: user.email,
      # To derive the login key again (account deletion asks for the password).
      key_salt: user.key_salt && Base.encode64(user.key_salt),
      display_name: user.display_name,
      username: user.username,
      username_changeable_at: Nosilence.Social.username_changeable_at(user),
      friend_requests_from: user.friend_requests_from,
      community_members_can_message: user.community_members_can_message,
      avatar: user.avatar_version,
      look: user.look,
      bio: user.bio,
      locale: user.locale,
      status: user.status,
      status_text: Nosilence.Profiles.status_text(user),
      status_expires_at: Nosilence.Profiles.status_text(user) && user.status_expires_at
    }
  end
end
