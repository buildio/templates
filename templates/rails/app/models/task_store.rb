require "json"
require "securerandom"
require "time"
require "thread"

class TaskStore
  def initialize
    @mutex = Mutex.new
    now = Time.now.utc.iso8601(3)
    @tasks = [
      { "id" => "76135c37-6071-4a23-a467-62efa9acd101", "title" => "Run the Rails example", "completed" => false, "tags" => ["rails"], "checklist" => [], "createdAt" => now, "updatedAt" => now },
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

