# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Storage.S3Test do
  use ExUnit.Case, async: true

  alias Nosilence.Storage.S3

  # AWS's own example of a presigned GET (Signature Version 4, query string).
  test "signs as AWS documents it" do
    config = [
      region: "us-east-1",
      access_key: "AKIAIOSFODNN7EXAMPLE",
      secret_key: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"
    ]

    query =
      S3.sign(
        "GET",
        "examplebucket.s3.amazonaws.com",
        "/test.txt",
        86_400,
        %{},
        config,
        ~U[2013-05-24 00:00:00Z]
      )

    assert query =~
             "X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404"

    assert query =~
             "X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request"
  end
end
