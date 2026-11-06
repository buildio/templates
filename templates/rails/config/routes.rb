Rails.application.routes.draw do
  get "/healthz", to: "tasks#health"
  get "/readyz", to: "tasks#ready"
  get "/", to: "tasks#asset", defaults: {asset: "index"}
  get "/app.js", to: "tasks#asset", defaults: {asset: "script"}
  get "/style.css", to: "tasks#asset", defaults: {asset: "style"}
  get "/api/tasks", to: "tasks#index"
  post "/api/tasks", to: "tasks#create"
  patch "/api/tasks/:id", to: "tasks#update"
  delete "/api/tasks/:id", to: "tasks#destroy"
  match "/healthz", to: "tasks#method_not_allowed", via: :all
  match "/readyz", to: "tasks#method_not_allowed", via: :all
  match "/api/tasks", to: "tasks#method_not_allowed", via: :all
  match "*path", to: "tasks#missing", via: :all
end
