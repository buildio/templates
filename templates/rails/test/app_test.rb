ENV["RAILS_ENV"] = "test"
require "minitest/autorun"
require "rack/test"
require_relative "../config/environment"

class RailsTaskAppTest < Minitest::Test
  include Rack::Test::Methods

  def app
    Rails.application
  end

  def setup
    Rails.application.config.x.task_store = TaskStore.new
    @previous_origin = ENV.delete("PUBLIC_ORIGIN")
  end

  def teardown
    @previous_origin ? ENV["PUBLIC_ORIGIN"] = @previous_origin : ENV.delete("PUBLIC_ORIGIN")
  end

  def json
    JSON.parse(last_response.body)
  end

  def write(path, value, method: :post, headers: {})
    public_send(method, path, JSON.generate(value), { "CONTENT_TYPE" => "application/json" }.merge(headers))
  end

  def created_task
    write "/api/tasks", { "title" => "Created in test" }
    assert_equal 201, last_response.status
    json.fetch("task")
  end

  def test_liveness_and_readiness_support_get_and_head
    %w[/healthz /readyz].each do |path|
      get path
      assert_equal 200, last_response.status
      assert_equal "server-memory", json.fetch("mode")
      head path
      assert_equal 200, last_response.status
      assert_empty last_response.body
      post path
      assert_equal 405, last_response.status
    end
  end

  def test_only_public_assets_are_served
    { "/" => "text/html", "/app.js" => "text/javascript", "/style.css" => "text/css" }.each do |path, mime|
      get path
      assert_equal 200, last_response.status
      assert_includes last_response.content_type, mime
      assert_equal "nosniff", last_response.headers.fetch("x-content-type-options")
    end
    %w[/Gemfile /app.rb /config/puma.rb /assets/missing.js /unknown /public/../app.rb].each do |path|
      get path
      assert_equal 404, last_response.status, path
    end
  end

  def test_task_crud_trims_and_preserves_false
    write "/api/tasks", { "title" => "  A new task  ", "completed" => false, "tags" => [" x ", "x"] }
    assert_equal 201, last_response.status
    task = json.fetch("task")
    assert_equal "A new task", task.fetch("title")
    assert_equal false, task.fetch("completed")
    assert_equal ["x"], task.fetch("tags")
    write "/api/tasks/#{task.fetch('id')}", { "title" => "Updated", "completed" => true }, method: :patch
    assert_equal 200, last_response.status
    assert_equal true, json.fetch("task").fetch("completed")
    get "/api/tasks"
    assert_equal "Updated", json.fetch("tasks").first.fetch("title")
    delete "/api/tasks/#{task.fetch('id')}"
    assert_equal 204, last_response.status
    assert_empty last_response.body
    delete "/api/tasks/#{task.fetch('id')}"
    assert_equal 404, last_response.status
  end

  def test_new_store_restores_fixtures
    created_task
    Rails.application.config.x.task_store = TaskStore.new
    get "/api/tasks"
    assert_equal 2, json.fetch("tasks").length
  end

  def test_invalid_task_inputs_are_rejected
    [nil, [], {}, { "title" => " " }, { "title" => "x" * 161 }, { "title" => "x", "completed" => 1 }, { "title" => "x", "admin" => true }].each do |value|
      write "/api/tasks", value
      assert_equal 400, last_response.status, value.inspect
    end
  end

  def test_invalid_tags_and_checklists_are_rejected
    [{ "tags" => [""] }, { "tags" => Array.new(11, "tag") }, { "checklist" => [{ "id" => "a", "text" => "ok", "completed" => "yes" }] }, { "checklist" => Array.new(2, { "id" => "a", "text" => "ok", "completed" => false }) }].each do |patch|
      write "/api/tasks", { "title" => "x" }.merge(patch)
      assert_equal 400, last_response.status
    end
  end

  def test_json_media_type_and_encoding_are_validated
    post "/api/tasks", '{"title":"x"}', "CONTENT_TYPE" => "text/plain"
    assert_equal 415, last_response.status
    ["{", "\xff".b, ""].each do |body|
      post "/api/tasks", body, "CONTENT_TYPE" => "application/json"
      assert_equal 400, last_response.status
    end
    post "/api/tasks", '{"title":"x"}', "CONTENT_TYPE" => "application/vnd.example+json"
    assert_equal 201, last_response.status
  end

  def test_request_body_is_bounded_even_without_content_length
    post "/api/tasks", "x" * 65_537, "CONTENT_TYPE" => "application/json"
    assert_equal 413, last_response.status
    post "/api/tasks", JSON.generate("title" => "x" * 65_537), "CONTENT_TYPE" => "application/json"
    assert_equal 413, last_response.status
    input = StringIO.new("x" * 65_537)
    status, = app.call(Rack::MockRequest.env_for("/api/tasks", method: "POST", input: input, "CONTENT_TYPE" => "application/json", "CONTENT_LENGTH" => ""))
    assert_equal 413, status
  end

  def test_browser_origin_checks_reject_cross_site_writes
    write "/api/tasks", { "title" => "bad" }, headers: { "HTTP_ORIGIN" => "https://elsewhere.example" }
    assert_equal 403, last_response.status
    write "/api/tasks", { "title" => "bad" }, headers: { "HTTP_SEC_FETCH_SITE" => "cross-site" }
    assert_equal 403, last_response.status
    write "/api/tasks", { "title" => "good" }, headers: { "HTTP_ORIGIN" => "http://example.org" }
    assert_equal 201, last_response.status
  end

  def test_public_origin_supports_https_reverse_proxies
    ENV["PUBLIC_ORIGIN"] = "https://rails.example"
    write "/api/tasks", { "title" => "good" }, headers: { "HTTP_ORIGIN" => "https://rails.example" }
    assert_equal 201, last_response.status
    write "/api/tasks", { "title" => "bad" }, headers: { "HTTP_ORIGIN" => "http://rails.example" }
    assert_equal 403, last_response.status
    ENV["PUBLIC_ORIGIN"] = "not a URL"
    write "/api/tasks", { "title" => "bad config" }, headers: { "HTTP_ORIGIN" => "https://rails.example" }
    assert_equal 503, last_response.status
  end

  def test_missing_and_invalid_ids_are_distinct
    write "/api/tasks/invalid", { "title" => "x" }, method: :patch
    assert_equal 400, last_response.status
    write "/api/tasks/00000000-0000-0000-0000-000000000000", { "title" => "x" }, method: :patch
    assert_equal 404, last_response.status
    put "/api/tasks"
    assert_equal 405, last_response.status
    assert_includes last_response.headers.fetch("allow"), "POST"
  end

  def test_internal_errors_do_not_expose_details
    broken = Object.new
    def broken.list = raise("private connection information")
    Rails.application.config.x.task_store = broken
    get "/api/tasks"
    assert_equal 503, last_response.status
    refute_includes last_response.body, "private"
    assert_equal "no-store", last_response.headers.fetch("cache-control")
  end

  def test_store_snapshots_cannot_mutate_shared_state
    store = TaskStore.new
    copy = store.list
    copy.first["title"] = "outside mutation"
    copy.first["tags"] << "outside tag"
    refute_equal "outside mutation", store.list.first.fetch("title")
    refute_includes store.list.first.fetch("tags"), "outside tag"
  end

  def test_concurrent_creates_keep_each_task
    store = TaskStore.new
    threads = Array.new(20) { |i| Thread.new { store.create("title" => "Concurrent #{i}") } }
    threads.each(&:value)
    assert_equal 22, store.list.length
    assert_equal 22, store.list.map { |task| task.fetch("id") }.uniq.length
  end
end
