# Live TV Catalog (Merged Feed)

Public, automated catalog feed merging [famelack-data](https://github.com/famelack/famelack-data) and [iptv-org/api](https://github.com/iptv-org/api) (direct HTTPS streams only, no YouTube URLs, no NSFW).

- Refreshes every 12 hours via GitHub Actions onto the `live-tv-data` orphan branch.
- Served via jsDelivr:
  `https://cdn.jsdelivr.net/gh/Senthur43565/live-tv-catalog@live-tv-data/catalog_merged.json`
