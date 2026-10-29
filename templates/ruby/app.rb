require "json"
require "securerandom"
require "time"
require "uri"
require "thread"
require "sinatra/base"

class TaskInputError < StandardError; end
class TaskHttpError < StandardError
  attr_reader :status
  def initialize(status, message)
    @status = status
    super(message)
  end
end

# Puma threads share this store. No files, database, sessions, or browser storage.
class TaskStore
  def initialize
    @mutex = Mutex.new
    now = Time.now.utc.iso8601(3)
    @tasks = [
      { "id" => "76135c37-6071-4a23-a467-62efa9acd101", "title" => "Run the Ruby example", "completed" => false, "tags" => ["ruby"], "checklist" => [], "createdAt" => now, "updatedAt" => now },
      { "id" => "76135c37-6071-4a23-a467-62efa9acd102", "title" => "Inspect the task API", "completed" => true, "tags" => [], "checklist" => [], "createdAt" => now, "updatedAt" => now }
    ]
  end

  def list
    @mutex.synchronize { copy(@tasks) }
  end

  def create(input)
    @mutex.synchronize do
      now = Time.now.utc.iso8601(3)
      task = { "id" => SecureRandom.uuid, "title" => input.fetch("title"), "completed" => false, "tags" => [], "checklist" => [], "createdAt" => now, "updatedAt" => now }.merge(copy(input))
      @tasks.unshift(task)
      copy(task)
    end
  end

  def update(id, input)
    @mutex.synchronize do
      task = @tasks.find { |value| value["id"] == id }
      next nil unless task
      task.merge!(copy(input)).merge!("updatedAt" => Time.now.utc.iso8601(3))
      copy(task)
    end
  end

  def remove(id)
    @mutex.synchronize { !@tasks.reject! { |task| task["id"] == id }.nil? }
  end

  private

  def copy(value)
    JSON.parse(JSON.generate(value))
  end
end

class RubyTaskApp < Sinatra::Base
  MAX_BODY_BYTES = 65_536
  UUID = /\A[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}\z/i
  PUBLIC_FILES = { "/" => ["index.html", "text/html"], "/app.js" => ["app.js", "text/javascript"], "/style.css" => ["style.css", "text/css"] }.freeze

  set :show_exceptions, false
  set :raise_errors, false
  set :dump_errors, false
  set :static, false
  set :host_authorization, permitted_hosts: []
  # This cookie-free API enforces its own Origin and Fetch Metadata checks.
  disable :protection

  def initialize(app = nil, store: TaskStore.new, public_origin: ENV["PUBLIC_ORIGIN"])
    super(app)
    @store = store
    @public_origin = public_origin
  end

  helpers do
    def json_response(value, code = 200)
      status code
      content_type "application/json", charset: "utf-8"
      JSON.generate(value)
    end

    def error_response(code, message)
      halt code, { "content-type" => "application/json; charset=utf-8", "cache-control" => "no-store", "x-content-type-options" => "nosniff" }, JSON.generate("error" => message)
    end

    def text(value, label, limit)
      raise TaskInputError, "#{label} must contain 1–#{limit} characters." unless value.is_a?(String) && !value.strip.empty? && value.strip.length <= limit
      value.strip
    end

    def object(value)
      raise TaskInputError, "Expected a JSON object." unless value.is_a?(Hash)
      value
    end

    def parse_input(value, create: false)
      input = object(value)
      allowed = %w[title completed tags checklist]
      raise TaskInputError, "Unknown task field." unless (input.keys - allowed).empty?
      raise TaskInputError, "Provide at least one task field." if input.empty?
      raise TaskInputError, "Title is required." if create && !input.key?("title")
      result = {}
      result["title"] = text(input["title"], "Title", 160) if input.key?("title")
      if input.key?("completed")
        raise TaskInputError, "Completed must be a boolean." unless [true, false].include?(input["completed"])
        result["completed"] = input["completed"]
      end
      if input.key?("tags")
        tags = input["tags"]
        raise TaskInputError, "Provide at most 10 tags." unless tags.is_a?(Array) && tags.length <= 10
        result["tags"] = tags.map { |tag| text(tag, "Tag", 32) }.uniq
      end
      if input.key?("checklist")
        items = input["checklist"]
        raise TaskInputError, "Provide at most 20 checklist items." unless items.is_a?(Array) && items.length <= 20
        result["checklist"] = items.map do |item|
          object(item)
          raise TaskInputError, "Unknown checklist field." unless (item.keys - %w[id text completed]).empty?
          raise TaskInputError, "Checklist completion must be a boolean." unless [true, false].include?(item["completed"])
          { "id" => text(item["id"], "Checklist ID", 80), "text" => text(item["text"], "Checklist text", 160), "completed" => item["completed"] }
        end
        ids = result["checklist"].map { |item| item["id"] }
        raise TaskInputError, "Checklist IDs must be unique." unless ids.uniq.length == ids.length
      end
      result
    end

    def read_json
      media = request.env["CONTENT_TYPE"].to_s.split(";", 2).first.to_s.strip.downcase
      raise TaskHttpError.new(415, "Send an application/json request body.") unless media == "application/json" || media.match?(%r{\Aapplication/[\w.+-]+\+json\z})
      declared = request.env["CONTENT_LENGTH"]
      if declared && !declared.empty?
        raise TaskInputError, "Invalid Content-Length header." unless declared.match?(/\A\d+\z/)
        raise TaskHttpError.new(413, "Request body exceeds 64 KiB.") if declared.to_i > MAX_BODY_BYTES
      end
      raw = request.body.read(MAX_BODY_BYTES + 1) || ""
      raise TaskHttpError.new(413, "Request body exceeds 64 KiB.") if raw.bytesize > MAX_BODY_BYTES
      raw = raw.dup.force_encoding(Encoding::UTF_8)
      raise TaskInputError, "The body must contain valid UTF-8 JSON." unless raw.valid_encoding?
      JSON.parse(raw)
    rescue JSON::ParserError
      raise TaskInputError, "The body must contain valid UTF-8 JSON."
    end

    def origin_of(value)
      uri = URI.parse(value)
      raise URI::InvalidURIError unless %w[http https].include?(uri.scheme) && uri.host && !uri.userinfo && !uri.fragment && (uri.path.empty? || uri.path == "/") && !uri.query
      default = uri.scheme == "https" ? 443 : 80
      "#{uri.scheme}://#{uri.hostname.downcase}#{uri.port == default ? '' : ":#{uri.port}"}"
    end

    def assert_mutation_origin
      raise TaskHttpError.new(403, "Cross-origin writes are not allowed.") if request.env["HTTP_SEC_FETCH_SITE"] == "cross-site"
      origin = request.env["HTTP_ORIGIN"]
      return unless origin
      begin
        expected = origin_of(@public_origin || request.base_url)
      rescue URI::InvalidURIError, ArgumentError
        raise TaskHttpError.new(503, "Check the PUBLIC_ORIGIN server configuration.")
      end
      begin
        raise URI::InvalidURIError unless origin_of(origin) == expected
      rescue URI::InvalidURIError, ArgumentError
        raise TaskHttpError.new(403, "Cross-origin writes are not allowed.")
      end
    end

    def task_id(id)
      raise TaskInputError, "Invalid task ID." unless id.match?(UUID)
      id
    end
  end

  before do
    headers "cache-control" => "no-store", "x-content-type-options" => "nosniff"
  end

  get "/healthz" do
    json_response("status" => "ok", "example" => "ruby", "mode" => "server-memory")
  end

  get "/readyz" do
    json_response("status" => "ready", "example" => "ruby", "mode" => "server-memory")
  end

  PUBLIC_FILES.each do |path, (filename, mime)|
    get(path) do
      content_type mime, charset: "utf-8"
      File.binread(File.join(__dir__, "public", filename))
    end
  end

  get "/api/tasks" do
    json_response("tasks" => @store.list)
  end

  post "/api/tasks" do
    assert_mutation_origin
    json_response({ "task" => @store.create(parse_input(read_json, create: true)) }, 201)
  end

  patch "/api/tasks/:id" do |id|
    assert_mutation_origin
    task = @store.update(task_id(id), parse_input(read_json))
    task ? json_response("task" => task) : error_response(404, "Task not found.")
  end

  delete "/api/tasks/:id" do |id|
    assert_mutation_origin
    @store.remove(task_id(id)) ? halt(204) : error_response(404, "Task not found.")
  end

  %w[/healthz /readyz /api/tasks].each do |path|
    %w[PUT PATCH DELETE POST OPTIONS].each do |verb|
      route verb, path do
        headers "allow" => (path == "/api/tasks" ? "GET, HEAD, POST" : "GET, HEAD")
        error_response(405, "Method not allowed.")
      end
    end
  end

  not_found { json_response({ "error" => "Route not found." }, 404) }
  error(TaskInputError) { error_response(400, env.fetch("sinatra.error").message) }
  error(TaskHttpError) do
    problem = env.fetch("sinatra.error")
    error_response(problem.status, problem.message)
  end
  error { error_response(503, "Service unavailable. Check the server configuration.") }
end
