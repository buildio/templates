require "json"
require "uri"

class TaskInputError < StandardError; end
class TaskHttpError < StandardError
  attr_reader :status
  def initialize(status, message)
    @status = status
    super(message)
  end
end

# Cookie-free JSON API: explicit browser Origin/Fetch Metadata checks protect writes.
class TasksController < ActionController::API
  MAX_BODY_BYTES = 65_536
  UUID = /\A[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}\z/i
  before_action :response_headers
  before_action :assert_mutation_origin, only: %i[create update destroy]
  rescue_from StandardError, with: :unexpected_error
  rescue_from TaskInputError, with: ->(error) { error_response(400, error.message) }
  rescue_from TaskHttpError, with: ->(error) { error_response(error.status, error.message) }

  def health
    render json: {status: "ok", example: "rails", mode: "server-memory"}
  end

  def ready
    render json: {status: "ready", example: "rails", mode: "server-memory"}
  end

  def index
    render json: {tasks: store.list}
  end

  def create
    render json: {task: store.create(parse_input(read_json, create: true))}, status: 201
  end

  def update
    task = store.update(task_id(params[:id]), parse_input(read_json))
    task ? render(json: {task: task}) : error_response(404, "Task not found.")
  end

  def destroy
    store.remove(task_id(params[:id])) ? head(204) : error_response(404, "Task not found.")
  end

  def asset
    files = {"index" => ["index.html", "text/html"], "script" => ["app.js", "text/javascript"], "style" => ["style.css", "text/css"]}
    filename, mime = files.fetch(params[:asset])
    render body: File.binread(Rails.root.join("public", filename)), content_type: "#{mime}; charset=utf-8"
  end

  def missing
    error_response(404, "Route not found.")
  end

  def method_not_allowed
    response.headers["Allow"] = request.path == "/api/tasks" ? "GET, HEAD, POST" : "GET, HEAD"
    error_response(405, "Method not allowed.")
  end

  private

  def store
    Rails.application.config.x.task_store
  end

  def response_headers
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
  end

  def error_response(code, message)
    render json: {error: message}, status: code
  end

  def unexpected_error(_error)
    error_response(503, "Service unavailable. Check the server configuration.")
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
        expected = origin_of(ENV["PUBLIC_ORIGIN"] || request.base_url)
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
