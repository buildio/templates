import os

bind = f"{os.environ.get('HOST', '0.0.0.0')}:{int(os.environ.get('PORT', '5150'))}"
workers = 1
worker_class = "gthread"
threads = 5
timeout = 30
accesslog = "-"
errorlog = "-"
capture_output = True
