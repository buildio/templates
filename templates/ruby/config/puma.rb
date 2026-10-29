environment ENV.fetch("RACK_ENV", "production")
bind "tcp://#{ENV.fetch('HOST', '0.0.0.0')}:#{Integer(ENV.fetch('PORT', '5140'))}"
threads 1, 5
workers 0
rackup File.expand_path("../config.ru", __dir__)
