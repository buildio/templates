require "bundler/setup"
require "ferrum"
require "net/http"
require "json"
require "timeout"
require "tempfile"

ROOT = File.expand_path("..", __dir__)
BROWSER_BASE_URL = ENV.fetch("BASE_URL", "http://127.0.0.1:#{ENV.fetch('PORT', '5141')}").sub(%r{/$}, "")

unless ENV["BASE_URL"]
  log = Tempfile.new("rails-example-server")
  server = Process.spawn({ "PORT" => URI(BROWSER_BASE_URL).port.to_s, "HOST" => "127.0.0.1", "PUBLIC_ORIGIN" => BROWSER_BASE_URL, "RAILS_ENV" => "production" }, "bundle", "exec", "puma", "-C", "config/puma.rb", chdir: ROOT, out: log, err: log, pgroup: true)
  at_exit do
    begin
      Process.kill("TERM", -server)
      Timeout.timeout(10) { Process.wait(server) }
    rescue Errno::ESRCH, Errno::ECHILD
      nil
    rescue Timeout::Error
      Process.kill("KILL", -server)
      Process.wait(server)
    ensure
      log.close!
    end
  end
  deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + 20
  loop do
    begin
      break if Net::HTTP.get_response(URI("#{BROWSER_BASE_URL}/readyz")).code == "200"
    rescue Errno::ECONNREFUSED, EOFError
      nil
    end
    raise "Puma failed to start: #{File.read(log.path)}" if Process.clock_gettime(Process::CLOCK_MONOTONIC) > deadline
    sleep 0.1
  end
end

require "minitest/autorun"

class RailsBrowserTest < Minitest::Test
  def setup
    options = { headless: true, timeout: 15, window_size: [1280, 900] }
    path = ENV["BROWSER_PATH"] || ENV["CHROME_BIN"]
    options[:browser_path] = path if path && !path.empty?
    options[:browser_options] = { "no-sandbox" => nil } if Process.uid.zero?
    @browser = Ferrum::Browser.new(**options)
  end

  def teardown
    @browser&.quit
  end

  def wait_until
    deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + 15
    until yield
      raise "Browser condition was not met before timeout." if Process.clock_gettime(Process::CLOCK_MONOTONIC) > deadline
      sleep 0.05
    end
  end

  def fill(selector, value)
    @browser.evaluate("(() => { const input = document.querySelector(#{selector.to_json}); input.value = #{value.to_json}; input.dispatchEvent(new Event('input', {bubbles:true})); return true; })()")
  end

  def row_for(title)
    @browser.css("#tasks > li").find { |row| row.at_css(".task-title")&.text == title }
  end

  def test_page_and_asset_handling
    @browser.go_to(BROWSER_BASE_URL)
    wait_until { @browser.at_css("h1")&.text == "Ruby on Rails" }
    assert_equal "Ruby on Rails", @browser.at_css("h1").text
    response = Net::HTTP.get_response(URI("#{BROWSER_BASE_URL}/assets/missing.js"))
    assert_equal "404", response.code
    assert_equal "", @browser.at_css("#error").text
  end

  def test_task_crud_survives_reload
    title = "Rails browser task #{Process.pid}-#{Time.now.to_i}-#{rand(100000)}"
    edited = "#{title} edited"
    @browser.go_to(BROWSER_BASE_URL)
    wait_until { @browser.at_css("#new-task") && !@browser.evaluate("document.querySelector('#new-task').disabled") }
    fill("#new-task", title)
    @browser.at_css("#create-task button").click
    wait_until { row_for(title) }
    row_for(title).css("button").find { |button| button.text == "Edit" }.click
    wait_until { @browser.at_css(".edit-task input") }
    fill(".edit-task input", edited)
    @browser.at_css(".edit-task button[type=submit]").click
    wait_until { row_for(edited) && !@browser.evaluate("document.querySelector('#new-task').disabled") }
    row_for(edited).at_css("input[type=checkbox]").click
    wait_until { row_for(edited)&.at_css(".task-title")&.attribute("class")&.include?("completed") && !@browser.evaluate("document.querySelector('#new-task').disabled") }
    @browser.go_to(BROWSER_BASE_URL)
    wait_until { row_for(edited)&.at_css(".task-title")&.attribute("class")&.include?("completed") }
    assert row_for(edited), "The server-memory task should survive a page reload."
    row_for(edited).css("button").find { |button| button.text == "Delete" }.click
    wait_until { !row_for(edited) }
    assert_nil row_for(edited)
  ensure
    if @browser
      # Clean up only this test's unique task, including after an assertion fails.
      response = Net::HTTP.get_response(URI("#{BROWSER_BASE_URL}/api/tasks"))
      if response.code == "200"
        JSON.parse(response.body).fetch("tasks").select { |task| [title, edited].include?(task["title"]) }.each do |task|
          uri = URI("#{BROWSER_BASE_URL}/api/tasks/#{task.fetch('id')}")
          Net::HTTP.start(uri.host, uri.port, use_ssl: uri.scheme == "https") { |http| http.request(Net::HTTP::Delete.new(uri)) }
        end
      end
    end
  end
end
