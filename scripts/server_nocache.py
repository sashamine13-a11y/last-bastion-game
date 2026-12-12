#!/usr/bin/env python3
"""Dev static server with no-store caching for testing builds."""
import http.server
import socketserver

class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

class Server(socketserver.TCPServer):
    allow_reuse_address = True

if __name__ == "__main__":
    Server(("127.0.0.1", 8898), Handler).serve_forever()
