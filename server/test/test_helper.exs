{:ok, _} = Nosilence.Storage.Memory.start_link([])
ExUnit.start()
Ecto.Adapters.SQL.Sandbox.mode(Nosilence.Repo, :manual)
