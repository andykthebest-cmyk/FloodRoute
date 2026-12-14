"""Build one road graph file per city from the DATA list in data.js.

Usage: python tools/build_graphs.py
Writes data/graphs/<city>.graph and checks the data for mistakes.
Uses only the Python standard library.
"""
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "graphs"


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def haversine(a, b):
    r = math.pi / 180
    h = (math.sin((b["lat"] - a["lat"]) * r / 2) ** 2
         + math.cos(a["lat"] * r) * math.cos(b["lat"] * r)
         * math.sin((b["lon"] - a["lon"]) * r / 2) ** 2)
    return 12742000 * math.asin(math.sqrt(h))


def load_cities():
    """Each city is one line of data.js that looks like ["Name","Country","places"],"""
    cities = []
    for line in (ROOT / "data.js").read_text(encoding="utf-8").splitlines():
        line = line.strip().rstrip(",")
        if line.startswith('["') and line.endswith("]"):
            cities.append(json.loads(line))
    return cities


def parse_places(text):
    places = []
    for item in text.split(";"):
        f = item.split(",")
        places.append({"name": f[0], "lat": float(f[1]), "lon": float(f[2]),
                       "exp": int(f[3]), "shelter": len(f) > 4 and f[4] == "S"})
    return places


def build_roads(P):
    """Link each place to its 2 nearest neighbours, then join any separate parts."""
    roads = {}

    def add(i, j):
        k = (min(i, j), max(i, j))
        if i != j and k not in roads:
            length = int(haversine(P[i], P[j]) * 1.35 + 0.5)
            risk = int((P[i]["exp"] + P[j]["exp"]) / 2 + 0.5)
            roads[k] = (length, risk)

    for i, p in enumerate(P):
        nearest = sorted((haversine(p, q), j) for j, q in enumerate(P))[1:3]
        for _, j in nearest:
            add(i, j)

    while True:
        parent = list(range(len(P)))

        def find(x):
            while parent[x] != x:
                parent[x] = parent[parent[x]]
                x = parent[x]
            return x

        for a, b in roads:
            parent[find(a)] = find(b)
        best = None
        for i in range(len(P)):
            for j in range(i + 1, len(P)):
                if find(i) != find(j):
                    d = haversine(P[i], P[j])
                    if best is None or d < best[0]:
                        best = (d, i, j)
        if best is None:
            return roads
        add(best[1], best[2])


def check(name, P):
    problems = []
    if not any(p["shelter"] for p in P):
        problems.append("no shelter")
    names = [p["name"] for p in P]
    for dup in {n for n in names if names.count(n) > 1}:
        problems.append("duplicate place " + dup)
    for p in P:
        if not 1 <= p["exp"] <= 9:
            problems.append(p["name"] + ": flood exposure must be 1 to 9")
        if not (-90 <= p["lat"] <= 90 and -180 <= p["lon"] <= 180):
            problems.append(p["name"] + ": bad coordinates")
    return [name + ": " + m for m in problems]


def graph_text(name, P, roads):
    lines = ["CITY " + name]
    for i, p in enumerate(P):
        kind = "S" if p["shelter"] else "H"
        lines.append(f"N {i} {p['name'].replace(' ', '_')} {p['lat']} {p['lon']} {p['exp']} {kind}")
    for (a, b), (length, risk) in sorted(roads.items()):
        lines.append(f"E {a} {b} {length} {risk}")
    return "\n".join(lines) + "\n"


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    problems = []
    for name, _country, text in load_cities():
        P = parse_places(text)
        problems += check(name, P)
        roads = build_roads(P)
        (OUT / (slug(name) + ".graph")).write_text(graph_text(name, P, roads), encoding="utf-8")
        print(f"{name}: {len(P)} places, {len(roads)} roads")
    for p in problems:
        print("PROBLEM:", p)
    print("done" if not problems else f"{len(problems)} problem(s) found")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
