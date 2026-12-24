"""Membuka Catatan Keuangan di browser laptop ini.

Cara pakai:  python jalankan.py
Berhenti:    tekan Ctrl+C
"""
import http.server
import sys
import threading
import webbrowser
from functools import partial
from pathlib import Path

PORT = 8080  # Bila diganti, daftarkan juga alamat barunya di Google Cloud Console.
FOLDER = Path(__file__).resolve().parent


class Handler(http.server.SimpleHTTPRequestHandler):
    # Ditulis jelas karena sebagian Windows salah mengenali jenis file .js.
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".css": "text/css",
        ".svg": "image/svg+xml",
        ".woff2": "font/woff2",
        ".webmanifest": "application/manifest+json",
    }

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


def main():
    url = f"http://localhost:{PORT}/"
    try:
        # Hanya bisa diakses dari laptop ini sendiri.
        server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), partial(Handler, directory=str(FOLDER)))
    except OSError:
        print(f"Port {PORT} sedang dipakai. Mungkin aplikasi sudah berjalan: buka {url}")
        sys.exit(1)
    print(f"Catatan Keuangan berjalan di {url}")
    print("Tekan Ctrl+C untuk berhenti.")
    if "--tanpa-browser" not in sys.argv:
        threading.Timer(0.5, webbrowser.open, [url]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nBerhenti.")


if __name__ == "__main__":
    main()
