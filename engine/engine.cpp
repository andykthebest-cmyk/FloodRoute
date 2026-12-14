// FloodRoute routing engine (C++17)
// usage: engine <graph file> <start id> <rain> [blocked, e.g. 1-2,3-4]
// Prints every reachable shelter as JSON, safest first.
#include <algorithm>
#include <cstdlib>
#include <fstream>
#include <functional>
#include <iomanip>
#include <iostream>
#include <queue>
#include <set>
#include <sstream>
#include <string>
#include <vector>
using namespace std;

struct Edge { int to; double len; int risk; };

int main(int argc, char** argv) {
    if (argc < 4) {
        cerr << "usage: engine <graph file> <start id> <rain> [blocked a-b,c-d]\n";
        return 1;
    }
    ifstream f(argv[1]);
    if (!f) { cerr << "cannot open " << argv[1] << "\n"; return 1; }
    int start = atoi(argv[2]);
    double rain = atof(argv[3]);

    set<pair<int, int>> blocked;
    if (argc > 4) {
        stringstream list(argv[4]);
        string tok;
        while (getline(list, tok, ',')) {
            int a, b; char dash;
            stringstream one(tok);
            if (one >> a >> dash >> b) blocked.insert({min(a, b), max(a, b)});
        }
    }

    vector<vector<Edge>> g;
    vector<bool> shelter;
    string tag;
    while (f >> tag) {
        if (tag == "N") {
            int id, exposure; string name, type; double lat, lon;
            f >> id >> name >> lat >> lon >> exposure >> type;
            if (id < 0) continue;
            if (id >= (int)g.size()) { g.resize(id + 1); shelter.resize(id + 1, false); }
            shelter[id] = (type == "S");
        } else if (tag == "E") {
            int a, b, risk; double len;
            f >> a >> b >> len >> risk;
            if (a < 0 || b < 0 || a >= (int)g.size() || b >= (int)g.size()) continue;
            g[a].push_back({b, len, risk});
            g[b].push_back({a, len, risk});
        } else {
            string rest; getline(f, rest);  // CITY line
        }
    }

    int n = g.size();
    if (start < 0 || start >= n) { cout << "{\"ok\":false}\n"; return 0; }

    const double INF = 1e18;
    vector<double> cost(n, INF), meters(n, 0);
    vector<int> prev(n, -1), maxRisk(n, 0);
    priority_queue<pair<double, int>, vector<pair<double, int>>, greater<>> pq;
    cost[start] = 0;
    pq.push({0, start});
    while (!pq.empty()) {
        auto [c, u] = pq.top();
        pq.pop();
        if (c > cost[u]) continue;
        for (const Edge& e : g[u]) {
            if (blocked.count({min(u, e.to), max(u, e.to)})) continue;
            if (e.risk * rain >= 12) continue;  // flooded
            double nc = c + e.len * (1 + 0.4 * e.risk * rain);
            if (nc < cost[e.to]) {
                cost[e.to] = nc;
                meters[e.to] = meters[u] + e.len;
                maxRisk[e.to] = max(maxRisk[u], e.risk);
                prev[e.to] = u;
                pq.push({nc, e.to});
            }
        }
    }

    vector<int> out;
    for (int i = 0; i < n; i++) if (shelter[i] && cost[i] < INF) out.push_back(i);
    sort(out.begin(), out.end(), [&](int a, int b) { return cost[a] < cost[b]; });

    cout << fixed << setprecision(1) << "{\"ok\":true,\"routes\":[";
    for (size_t k = 0; k < out.size(); k++) {
        int s = out[k];
        vector<int> path;
        for (int v = s; v != -1; v = prev[v]) path.push_back(v);
        reverse(path.begin(), path.end());
        if (k) cout << ",";
        cout << "{\"shelter\":" << s << ",\"meters\":" << meters[s] << ",\"cost\":" << cost[s]
             << ",\"maxRisk\":" << maxRisk[s] << ",\"path\":[";
        for (size_t i = 0; i < path.size(); i++) cout << (i ? "," : "") << path[i];
        cout << "]}";
    }
    cout << "]}\n";
    return 0;
}
