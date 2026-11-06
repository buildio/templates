require "json"
require "stringio"

# Run before Rails parses or logs parameters, including streamed request bodies.
class TaskBodyLimit
  MAX_BODY_BYTES = 65_536

  def initialize(app)
    @app = app
  end

  def call(env)
    input = env["rack.input"]
    if input
      declared = env["CONTENT_LENGTH"]
      return error(413) if declared && declared.to_i > MAX_BODY_BYTES
      body = input.read(MAX_BODY_BYTES + 1) || ""
      return error(413) if body.bytesize > MAX_BODY_BYTES
      env["rack.input"] = StringIO.new(body)
    end
    @app.call(env)
  end

  private

  def error(code)
    [code, {"content-type" => "application/json; charset=utf-8", "cache-control" => "no-store", "x-content-type-options" => "nosniff"}, [JSON.generate(error: "Request body exceeds 64 KiB.")]]
  end
end
