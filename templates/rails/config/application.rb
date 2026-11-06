require_relative "boot"
require "rails"
require "action_controller/railtie"
require_relative "../app/models/task_store"
require_relative "../lib/task_body_limit"

module RailsTaskBoard
  class Application < Rails::Application
    config.load_defaults 8.1
    config.api_only = true
    config.middleware.insert_before 0, TaskBodyLimit
    config.filter_parameters += [:title, :tags, :checklist]
    config.eager_load = ENV.fetch("RAILS_ENV", "development") == "production"
    config.secret_key_base = ENV.fetch("SECRET_KEY_BASE") { SecureRandom.hex(64) }
    config.public_file_server.enabled = false
    config.hosts.clear
    config.log_level = :info
    config.logger = ActiveSupport::Logger.new($stdout)
    config.x.task_store = TaskStore.new
  end
end
