  location = /api/screen/capture {
    client_max_body_size 530432;
    proxy_pass http://127.0.0.1:8082;
    proxy_set_header Host 141.144.255.170;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto https;
    proxy_set_header Connection "";
    proxy_http_version 1.1;
    proxy_connect_timeout 5s;
    proxy_read_timeout 25s;
  }
