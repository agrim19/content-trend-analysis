function l2normalize(v: number[]): number[] {
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  if (norm === 0) return v;
  return v.map((x) => x / norm);
}

function euclidean(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2;
  return Math.sqrt(sum);
}

function randomCentroids(vectors: number[][], k: number): number[][] {
  const indices = new Set<number>();
  while (indices.size < k) indices.add(Math.floor(Math.random() * vectors.length));
  return [...indices].map((i) => [...vectors[i]]);
}

function assign(vectors: number[][], centroids: number[][]): number[] {
  return vectors.map((v) => {
    let best = 0;
    let bestDist = Infinity;
    for (let c = 0; c < centroids.length; c++) {
      const d = euclidean(v, centroids[c]);
      if (d < bestDist) { bestDist = d; best = c; }
    }
    return best;
  });
}

function recomputeCentroids(vectors: number[][], assignments: number[], k: number): number[][] {
  const dim = vectors[0].length;
  const sums: number[][] = Array.from({ length: k }, () => new Array(dim).fill(0));
  const counts: number[] = new Array(k).fill(0);
  for (let i = 0; i < vectors.length; i++) {
    const c = assignments[i];
    counts[c]++;
    for (let d = 0; d < dim; d++) sums[c][d] += vectors[i][d];
  }
  return sums.map((s, c) => counts[c] === 0 ? s : s.map((x) => x / counts[c]));
}

function kmeans(vectors: number[][], k: number, maxIter = 100): { assignments: number[]; centroids: number[][] } {
  let centroids = randomCentroids(vectors, k);
  let assignments = assign(vectors, centroids);

  for (let iter = 0; iter < maxIter; iter++) {
    centroids = recomputeCentroids(vectors, assignments, k);
    const newAssignments = assign(vectors, centroids);
    if (newAssignments.every((a, i) => a === assignments[i])) break;
    assignments = newAssignments;
  }

  return { assignments, centroids };
}

function computeSilhouetteScores(normalized: number[][], assignments: number[], k: number): number[] {
  const n = normalized.length;
  const scores: number[] = new Array(n).fill(0);
  const clusterMembers: number[][] = Array.from({ length: k }, () => []);
  for (let i = 0; i < n; i++) clusterMembers[assignments[i]].push(i);

  for (let i = 0; i < n; i++) {
    const myCluster = assignments[i];
    const sameMembers = clusterMembers[myCluster].filter((j) => j !== i);
    if (sameMembers.length === 0) continue;

    const a = sameMembers.reduce((s, j) => s + euclidean(normalized[i], normalized[j]), 0) / sameMembers.length;

    let b = Infinity;
    for (let c = 0; c < k; c++) {
      if (c === myCluster || clusterMembers[c].length === 0) continue;
      const dist = clusterMembers[c].reduce((s, j) => s + euclidean(normalized[i], normalized[j]), 0) / clusterMembers[c].length;
      if (dist < b) b = dist;
    }

    scores[i] = b === Infinity ? 0 : (b - a) / Math.max(a, b);
  }

  return scores;
}

export interface ClusterMember {
  index: number;
  silhouette: number;
  distanceToCentroid: number;
}

export interface Cluster {
  centroid: number[];
  members: ClusterMember[];
  representatives: number[];
  meanSilhouette: number;
}

export function clusterVectors(vectors: number[][], k: number, representativesPerCluster: number): Cluster[] {
  const normalized = vectors.map(l2normalize);
  const { assignments, centroids } = kmeans(normalized, k);
  const scores = computeSilhouetteScores(normalized, assignments, k);

  const clusterMap = new Map<number, ClusterMember[]>();
  for (let i = 0; i < normalized.length; i++) {
    const c = assignments[i];
    if (!clusterMap.has(c)) clusterMap.set(c, []);
    clusterMap.get(c)!.push({
      index: i,
      silhouette: scores[i],
      distanceToCentroid: euclidean(normalized[i], centroids[c]),
    });
  }

  return Array.from(clusterMap.entries()).map(([, members]) => {
    const valid = members.filter((m) => m.silhouette >= 0);
    const sorted = [...valid].sort((a, b) => a.distanceToCentroid - b.distanceToCentroid);
    const representatives = sorted.slice(0, representativesPerCluster).map((m) => m.index);
    const meanSilhouette = valid.length > 0
      ? valid.reduce((s, m) => s + m.silhouette, 0) / valid.length
      : 0;
    return { centroid: centroids[members[0].index] ?? [], members: valid, representatives, meanSilhouette };
  });
}
