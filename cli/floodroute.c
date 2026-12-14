/* FloodRoute command line report (C)
   usage: floodroute <graph file> <start id> <rain> [blocked a-b,c-d] */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define MAXN 64
#define MAXE 256
#define INF 1e18

typedef struct { char name[64]; int shelter; } Place;
typedef struct { int a, b, risk; double len; } Road;

static Place P[MAXN];
static Road R[MAXE];
static int np = 0, nr = 0;
static int blocked[MAXN][MAXN];
static char city[64] = "";
static double cost[MAXN], meters[MAXN];
static int prevn[MAXN], maxr[MAXN], done[MAXN];

static int minutes(double km, double kmh) {
    int m = (int)(km / kmh * 60 + 0.5);
    return m < 1 ? 1 : m;
}

int main(int argc, char **argv) {
    if (argc < 4) {
        fprintf(stderr, "usage: floodroute <graph file> <start id> <rain> [blocked a-b,c-d]\n");
        return 1;
    }
    FILE *f = fopen(argv[1], "r");
    if (!f) { fprintf(stderr, "cannot open %s\n", argv[1]); return 1; }
    int start = atoi(argv[2]);
    double rain = atof(argv[3]);

    char line[256];
    while (fgets(line, sizeof line, f)) {
        int id, exposure, a, b, risk;
        double lat, lon, len;
        char name[64], type;
        if (strncmp(line, "CITY ", 5) == 0) {
            snprintf(city, sizeof city, "%.63s", line + 5);
            city[strcspn(city, "\r\n")] = 0;
        } else if (sscanf(line, "N %d %63s %lf %lf %d %c", &id, name, &lat, &lon, &exposure, &type) == 6
                   && id >= 0 && id < MAXN) {
            for (char *c = name; *c; c++) if (*c == '_') *c = ' ';
            snprintf(P[id].name, sizeof P[id].name, "%s", name);
            P[id].shelter = (type == 'S');
            if (id + 1 > np) np = id + 1;
        } else if (sscanf(line, "E %d %d %lf %d", &a, &b, &len, &risk) == 4
                   && nr < MAXE && a >= 0 && b >= 0 && a < MAXN && b < MAXN) {
            R[nr].a = a; R[nr].b = b; R[nr].len = len; R[nr].risk = risk;
            nr++;
        }
    }
    fclose(f);

    if (argc > 4) {
        char buf[512];
        snprintf(buf, sizeof buf, "%s", argv[4]);
        for (char *t = strtok(buf, ","); t; t = strtok(NULL, ",")) {
            int a, b;
            if (sscanf(t, "%d-%d", &a, &b) == 2 && a >= 0 && b >= 0 && a < MAXN && b < MAXN)
                blocked[a][b] = blocked[b][a] = 1;
        }
    }
    if (start < 0 || start >= np) { printf("Unknown start id %d\n", start); return 1; }

    for (int i = 0; i < np; i++) { cost[i] = INF; prevn[i] = -1; }
    cost[start] = 0;
    for (;;) {
        int u = -1;
        for (int i = 0; i < np; i++)
            if (!done[i] && cost[i] < INF && (u < 0 || cost[i] < cost[u])) u = i;
        if (u < 0) break;
        done[u] = 1;
        for (int e = 0; e < nr; e++) {
            int v;
            if (R[e].a == u) v = R[e].b;
            else if (R[e].b == u) v = R[e].a;
            else continue;
            if (v >= np || blocked[u][v] || R[e].risk * rain >= 12) continue;
            double nc = cost[u] + R[e].len * (1 + 0.4 * R[e].risk * rain);
            if (nc < cost[v]) {
                cost[v] = nc;
                meters[v] = meters[u] + R[e].len;
                maxr[v] = maxr[u] > R[e].risk ? maxr[u] : R[e].risk;
                prevn[v] = u;
            }
        }
    }

    int order[MAXN], n = 0;
    for (int i = 0; i < np; i++) if (P[i].shelter && cost[i] < INF) order[n++] = i;
    for (int i = 1; i < n; i++) {  /* insertion sort, safest first */
        int k = order[i], j = i - 1;
        while (j >= 0 && cost[order[j]] > cost[k]) { order[j + 1] = order[j]; j--; }
        order[j + 1] = k;
    }

    printf("FLOODROUTE EVACUATION REPORT\nCity: %s\nStarting point: %s\nRain level: %.1f\n",
           city, P[start].name, rain);
    if (n == 0) {
        printf("\nNO SAFE ROUTE. Stay where you are and call your local emergency number.\n");
        return 0;
    }
    for (int i = 0; i < n; i++) {
        int s = order[i], path[MAXN], len = 0;
        for (int v = s; v != -1; v = prevn[v]) path[len++] = v;
        double km = meters[s] / 1000;
        if (i == 0) printf("\nRECOMMENDED: %s\n", P[s].name);
        else printf("\nOPTION %d: %s\n", i + 1, P[s].name);
        printf("  %.1f km, %d min on foot, %d min by vehicle%s\n", km, minutes(km, 5), minutes(km, 25),
               maxr[s] >= 6 ? " (high-risk road)" : "");
        printf("  Path: ");
        for (int k = len - 1; k >= 0; k--) printf("%s%s", P[path[k]].name, k ? " -> " : "\n");
    }
    printf("\nThis is a demo. Follow official guidance from local authorities.\n");
    return 0;
}
