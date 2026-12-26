mod encoder;
mod posts;
mod search;

use std::{
    collections::BTreeMap,
    fs,
    io::Write,
    path::{Path, PathBuf},
};

use anyhow::{Context, Result, ensure};
use clap::Parser;
use encoder::Encoder;
use serde::Serialize;
use sha2::{Digest, Sha256};

#[derive(Parser)]
#[command(version, about)]
struct Args {
    /// Root of the Astro blog collection, including dated subfolders.
    #[arg(short, long, default_value = "src/content/blog")]
    input: PathBuf,
    /// JSON destination. The parent directory is created when needed.
    #[arg(short, long, default_value = "recommendations.json")]
    output: PathBuf,
    /// Local all-MiniLM-L6-v2 files. Skips the Hugging Face download.
    #[arg(long)]
    model_dir: Option<PathBuf>,
    /// Optional local directory for reusing unchanged post embeddings.
    #[arg(long)]
    cache_dir: Option<PathBuf>,
    /// Export the searchable documents and aligned float32 vectors here.
    #[arg(long)]
    search_dir: Option<PathBuf>,
}

#[derive(Serialize)]
struct Related<'a> {
    slug: &'a str,
    similarity: f32,
}

fn main() -> Result<()> {
    let args = Args::parse();
    ensure!(
        args.output.extension().is_some_and(|ext| ext == "json"),
        "output must end in .json"
    );
    let posts = posts::read(&args.input)?;
    eprintln!("Found {} published posts.", posts.len());
    let vectors = embeddings(&posts, &args)?;
    if let Some(dir) = &args.search_dir {
        search::export(dir, &posts, &vectors)?;
    }
    let rankings = recommend(&vectors);
    write_json(&args.output, &rankings)?;
    eprintln!(
        "Wrote recommendations for {} posts to {}",
        rankings.len(),
        args.output.display()
    );
    Ok(())
}

// Hash the text actually sent to the tokenizer, so edits to an excerpt invalidate it.
fn cache_path(dir: &Path, text: &str) -> PathBuf {
    let key = format!(
        "mean-v1/{}/{}:{text}",
        encoder::REVISION,
        encoder::MAX_TOKENS
    );
    let hash = hex::encode(Sha256::digest(key.as_bytes()));
    dir.join(format!("{hash}.json"))
}

fn embeddings<'a>(
    posts: &'a BTreeMap<String, posts::Post>,
    args: &Args,
) -> Result<BTreeMap<&'a str, Vec<f32>>> {
    let mut vectors = BTreeMap::new();
    let mut pending = Vec::new();
    for (slug, post) in posts {
        let text = &post.excerpt;
        let cache = args.cache_dir.as_ref().map(|d| cache_path(d, text));
        let cached = cache
            .as_ref()
            .and_then(|path| fs::read(path).ok())
            .and_then(|raw| serde_json::from_slice::<Vec<f32>>(&raw).ok())
            .filter(|v| encoder::valid_vector(v));
        if let Some(v) = cached {
            vectors.insert(slug.as_str(), v);
        } else {
            pending.push((slug.as_str(), text.as_str(), cache));
        }
    }
    if pending.is_empty() {
        eprintln!("Reused all {} embeddings.", posts.len());
        return Ok(vectors);
    }

    let model = Encoder::load(args.model_dir.as_deref())
        .context("loading all-MiniLM-L6-v2. Check the network or use --model-dir")?;
    const BATCH: usize = 8;
    for chunk in pending.chunks(BATCH) {
        let texts = chunk.iter().map(|(_, text, _)| *text).collect::<Vec<_>>();
        let batch = model.embed(&texts)?;
        for ((slug, _, cache), vector) in chunk.iter().zip(batch) {
            if let Some(path) = cache {
                write_json(path, &vector)?;
            }
            vectors.insert(*slug, vector);
        }
        if vectors.len() % 64 < BATCH || vectors.len() == posts.len() {
            eprintln!("Embeddings ready: {}/{}", vectors.len(), posts.len());
        }
    }
    Ok(vectors)
}

// Normalized vectors have length one, so their dot product is cosine similarity.
fn dot(a: &[f32], b: &[f32]) -> f32 {
    debug_assert_eq!(a.len(), b.len());
    a.iter().zip(b).map(|(x, y)| x * y).sum()
}

fn recommend<'a>(vectors: &BTreeMap<&'a str, Vec<f32>>) -> BTreeMap<&'a str, Vec<Related<'a>>> {
    let mut result = BTreeMap::new();
    for (&slug, vector) in vectors {
        let mut scores = Vec::new();
        for (&other, candidate) in vectors {
            if slug != other {
                scores.push(Related {
                    slug: other,
                    similarity: dot(vector, candidate).clamp(-1.0, 1.0),
                });
            }
        }
        scores.sort_unstable_by(|a, b| {
            b.similarity
                .total_cmp(&a.similarity)
                .then_with(|| a.slug.cmp(b.slug))
        });
        scores.truncate(3);
        result.insert(slug, scores);
    }
    result
}

// Only replace the previous file after all bytes have been written successfully.
fn write_json(path: &Path, data: &impl Serialize) -> Result<()> {
    let mut bytes = serde_json::to_vec_pretty(data)?;
    bytes.push(b'\n');
    write_bytes(path, &bytes)
}

fn write_bytes(path: &Path, bytes: &[u8]) -> Result<()> {
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    fs::create_dir_all(parent).with_context(|| format!("creating {}", parent.display()))?;
    let mut tmp = tempfile::NamedTempFile::new_in(parent)?;
    tmp.write_all(bytes)?;
    tmp.persist(path)
        .with_context(|| format!("writing {}", path.display()))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn excludes_self_and_breaks_ties_by_slug() {
        let vectors = BTreeMap::from([
            ("current", vec![1., 0.]),
            ("opposite", vec![-1., 0.]),
            ("b", vec![0., 1.]),
            ("a", vec![0., -1.]),
            ("another", vec![1., 0.]),
        ]);
        let results = recommend(&vectors);
        let slugs: Vec<_> = results["current"].iter().map(|p| p.slug).collect();
        assert_eq!(slugs, ["another", "a", "b"]);
        assert_eq!(results["current"][0].similarity, 1.);
        assert!(results.values().all(|v| v.len() == 3));
    }

    #[test]
    fn handles_small_collections() {
        let mut vectors = BTreeMap::from([("a", vec![1.])]);
        assert!(recommend(&vectors)["a"].is_empty());
        vectors.insert("b", vec![-1.]);
        assert_eq!(recommend(&vectors)["a"][0].similarity, -1.);
    }
}
