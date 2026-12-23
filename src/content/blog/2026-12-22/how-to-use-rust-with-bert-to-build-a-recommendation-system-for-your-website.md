---
title: "Building a Content-Based Recommendation Engine in Rust Using Candle and Hugging Face"
tags: ["Node.js"]
description: "Building a Content-Based Recommendation Engine in Rust Using Candle and Hugging Face"
category:
date: 2026-12-22
cover_image: "./how-to-use-rust-with-bert-to-build-a-recommendation-system-for-your-website.png"
---

One of the first examples I saw of AI in a website was when I started seeing recommendations from Amazon when shopping for items on their site. Good recommendation systems do not get the attention they deserve. Netflix famously had a competition to come up with the best recommendation system for their site. It got a lot of contributors, including [Geoffrey Hinton](https://en.wikipedia.org/wiki/Geoffrey_Hinton), the godfather of AI.

The original recommendation systems used customer or user statistics to judge whether or not you would want to buy a product or view certain content. The idea is based on your tastes and interests which align with similar tastes and interests of others. One example might be if you watched Pulp Fiction on Netflix, and other users who watched Pulp Fiction also watched Once Upon a Time in Hollywood, you might want to watch the same movie.

The original recommendation systems where based on two different approaches, Collaborative filtering and Content-based filtering. Collaborative filtering finds patterns based on the behavior of similar users while Content-based filtering finds items with similar characteristics. There are also approaches where you can combine the two into Hybrid filtering. Today's recommendation systems often use multiple different approaches in the same model.

With the introduction of the [Attention is all you Need](https://en.wikipedia.org/wiki/Attention_Is_All_You_Need) paper back in 2017, many of these systems now incorporate models using transformers. Google uses similar technology as part of their search. Google developed the BERT model for being able to understand text in their index based on the transformer technology. Nowadays it is very common to use BERT in many NLP tasks. There is even a BERT model called Bert4Rec specifically made for recommendation systems.

## Adding BERT recommendations to my website

I have been learning Rust as part of a Rust study group. One of the reasons why I wanted to learn Rust was so I could write code that would run AI inference as performant as possible. My website is a static blog based on the Astro project. Most of my content on my site is in a markdown format. I decided I wanted to incorporate BERT into a recommendation system for my blog posts.

There are a number of different BERT models you can use for recommendation systems including Bert4Rec and Sentence-BERT. I do not track users on my site, so I wanted my recommendations to be based solely on content-based filtering. For this use case it was better to use a Sentence-BERT model.

For this example I went with a BERT based model on Hugging Face called [sentence-transformers/all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2). This model uses embedding dimensions that are 384 values wide.

The nice thing about this model is that it is small enough that it can run commodity hardware. So you will not need high end GPU/TPU hardware to train and provide inference.

## Training and the dataset and providing inference with Rust

To try to cut down on the amount of time it would take to run the training and provide inference with the model, I used [Rust](https://rust-lang.org/) and the [Candle](https://docs.rs/candle-core/latest/candle_core/) crate. Candle is a crate created by Hugging Face to train and run safetensor models from PyTorch, but in Rust.

I split my app into an encoder, a markdown parser and a main entry point. I used the parser below to gather text from my markdown posts that I could use for training the model for recommendations.

```rust
use std::{collections::BTreeMap, fs, path::Path};

use anyhow::{Context, Result, bail, ensure};
use pulldown_cmark::{Event, Parser, Tag, TagEnd};
use serde::Deserialize;
use walkdir::WalkDir;

#[derive(Deserialize)]
struct Frontmatter {
    title: Option<String>,
    description: Option<String>,
    slug: Option<String>,
    #[serde(default)]
    draft: bool,
}

pub fn read(root: &Path) -> Result<BTreeMap<String, String>> {
    ensure!(root.is_dir(), "missing blog directory {}", root.display());
    let mut posts = BTreeMap::new();
    for entry in WalkDir::new(root).sort_by_file_name() {
        let entry = entry?;
        let path = entry.path();
        if !entry.file_type().is_file()
            || !matches!(
                path.extension().and_then(|s| s.to_str()),
                Some("md" | "markdown" | "mdx")
            )
        {
            continue;
        }
        let source =
            fs::read_to_string(path).with_context(|| format!("reading {}", path.display()))?;
        let Some((id, text)) = parse(path.strip_prefix(root)?, &source)
            .with_context(|| format!("parsing {}", path.display()))?
        else {
            continue;
        };
        if posts.insert(id.clone(), text).is_some() {
            bail!(
                "duplicate /blog/{id}/ at {}. Give one post a unique slug",
                path.display()
            );
        }
    }
    ensure!(
        !posts.is_empty(),
        "no published Markdown files in {}",
        root.display()
    );
    Ok(posts)
}

fn parse(path: &Path, source: &str) -> Result<Option<(String, String)>> {
    let source = source.trim_start_matches('\u{feff}').replace("\r\n", "\n");
    let mut lines = source.split_inclusive('\n');
    ensure!(
        lines.next().is_some_and(|line| line.trim_end() == "---"),
        "expected YAML frontmatter"
    );
    let mut yaml = String::new();
    loop {
        let line = lines.next().context("missing closing --- in frontmatter")?;
        if line.trim_end() == "---" {
            break;
        }
        yaml.push_str(line);
    }
    let meta: Frontmatter = yaml_serde::from_str(&yaml)?;
    if meta.draft {
        return Ok(None);
    }
    let title = meta.title.as_deref().unwrap_or("").trim();
    ensure!(!title.is_empty(), "missing post title");

    // Astro's glob loader slugifies the filename. The site's getBlogSlug()
    // keeps only the last part, so date folders do not appear in the JSON.
    let stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .context("invalid filename")?;
    let mut id = github_slugger::slug(stem);
    if id == "index"
        && let Some(folder) = path.parent().and_then(Path::file_name)
    {
        id = github_slugger::slug(folder.to_str().context("invalid folder name")?);
    }
    if let Some(custom) = meta.slug.filter(|s| !s.is_empty()) {
        id = custom.rsplit('/').next().unwrap_or_default().to_owned();
    }
    ensure!(!id.trim().is_empty(), "empty post slug");

    let mut text = title.to_owned();
    if let Some(description) = meta.description.as_deref().map(str::trim)
        && !description.is_empty()
        && description != title
    {
        text.push('\n');
        text.push_str(description);
    }
    let mdx = path.extension().is_some_and(|e| e == "mdx");
    let body = lines
        .filter(|s| {
            !mdx || !(s.trim_start().starts_with("import ")
                || s.trim_start().starts_with("export "))
        })
        .collect::<String>();
    let mut skip = false;
    for event in Parser::new(&body) {
        match event {
            Event::Start(Tag::CodeBlock(_) | Tag::Image { .. }) => skip = true,
            Event::End(TagEnd::CodeBlock | TagEnd::Image) => skip = false,
            Event::Text(s) | Event::Code(s) if !skip => {
                text.push(' ');
                text.push_str(&s);
            }
            _ => {}
        }
    }
    // Bound the tokenizer's work on long posts. WordPiece applies the exact limit.
    let excerpt = text
        .split_whitespace()
        .take(256)
        .collect::<Vec<_>>()
        .join(" ");
    Ok(Some((id, excerpt)))
}
```

I then used the following module to encode the text into the model. If you look at the code below you can see an Encoder struct that has two methods called `load` and `embed`. The load method loads the open weights from Hugging Face, and the `embed` method takes the text from the posts and fine tunes the model with those text embeddings.

```rust
use std::{fs, path::Path};

use anyhow::{Context, Result, ensure};
use candle_core::{DType, Device, Tensor};
use candle_nn::VarBuilder;
use candle_transformers::models::bert::{BertModel, Config};
use hf_hub::{Repo, RepoType, api::sync::ApiBuilder};
use tokenizers::{PaddingParams, Tokenizer, TruncationParams};

const MODEL: &str = "sentence-transformers/all-MiniLM-L6-v2";
pub const REVISION: &str = "1110a243fdf4706b3f48f1d95db1a4f5529b4d41";
pub const DIM: usize = 384;
pub const MAX_TOKENS: usize = 256;

pub struct Encoder {
    tokenizer: Tokenizer,
    model: BertModel,
}

impl Encoder {
    /// Supply a local copy for offline use. Otherwise the Hub caches all three files.
    pub fn load(local: Option<&Path>) -> Result<Self> {
        let [config, tokenizer, weights] = if let Some(dir) = local {
            ["config.json", "tokenizer.json", "model.safetensors"].map(|name| dir.join(name))
        } else {
            let api = ApiBuilder::from_env()
                .with_token(None)
                .with_retries(2)
                .build()?;
            let repo = api.repo(Repo::with_revision(
                MODEL.to_owned(),
                RepoType::Model,
                REVISION.to_owned(),
            ));
            [
                repo.get("config.json")?,
                repo.get("tokenizer.json")?,
                repo.get("model.safetensors")?,
            ]
        };

        let config: Config = serde_json::from_slice(&fs::read(config)?)?;
        ensure!(
            config.hidden_size == DIM,
            "expected the {DIM}-dimensional MiniLM model"
        );
        let mut tokenizer = Tokenizer::from_file(tokenizer).map_err(anyhow::Error::msg)?;
        // Override the fixed 128-token padding in the raw tokenizer file.
        tokenizer.with_padding(Some(PaddingParams::default()));
        tokenizer
            .with_truncation(Some(TruncationParams {
                max_length: MAX_TOKENS,
                ..Default::default()
            }))
            .map_err(anyhow::Error::msg)?;

        let vb =
            VarBuilder::from_buffered_safetensors(fs::read(weights)?, DType::F32, &Device::Cpu)?;
        let model = BertModel::load(vb, &config).context("loading MiniLM weights")?;
        Ok(Self { tokenizer, model })
    }

    pub fn embed(&self, texts: &[&str]) -> Result<Vec<Vec<f32>>> {
        ensure!(!texts.is_empty(), "cannot encode an empty batch");
        let batch = self
            .tokenizer
            .encode_batch(texts.to_vec(), true)
            .map_err(anyhow::Error::msg)?;
        let device = &self.model.device;
        let shape = (batch.len(), batch[0].len());
        let ids = batch
            .iter()
            .flat_map(|e| e.get_ids().iter().copied())
            .collect();
        let masks = batch
            .iter()
            .flat_map(|e| e.get_attention_mask().iter().copied())
            .collect();
        let ids = Tensor::from_vec(ids, shape, device)?;
        let mask = Tensor::from_vec(masks, shape, device)?;

        // Each input is one passage, so all token type IDs are zero.
        let hidden = self.model.forward(&ids, &ids.zeros_like()?, Some(&mask))?;
        let vectors = pool_and_normalize(&hidden, &mask)?.to_vec2::<f32>()?;
        ensure!(
            vectors.iter().all(|v| valid_vector(v)),
            "invalid MiniLM embedding"
        );
        Ok(vectors)
    }
}

/// [batch, tokens, 384] -> [batch, 384]. Exclude padding from both sum and count.
fn pool_and_normalize(hidden: &Tensor, mask: &Tensor) -> candle_core::Result<Tensor> {
    let mask = mask.to_dtype(DType::F32)?.unsqueeze(2)?;
    let sum = hidden.broadcast_mul(&mask)?.sum(1)?;
    let mean = sum.broadcast_div(&mask.sum(1)?)?;
    let norms = mean.sqr()?.sum_keepdim(1)?.sqrt()?;
    mean.broadcast_div(&norms)
}

pub fn valid_vector(v: &[f32]) -> bool {
    v.len() == DIM && (v.iter().map(|x| x * x).sum::<f32>() - 1.0).abs() < 1e-4
}
```

I then create the embeddings and make the recommendations in the `main` entry point in the command line application. The following `main` module is a command line application that can take arguments for the path to our posts and model.  

```rust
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
    posts: &'a BTreeMap<String, String>,
    args: &Args,
) -> Result<BTreeMap<&'a str, Vec<f32>>> {
    let mut vectors = BTreeMap::new();
    let mut pending = Vec::new();
    for (slug, text) in posts {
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
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    fs::create_dir_all(parent).with_context(|| format!("creating {}", parent.display()))?;
    let mut tmp = tempfile::NamedTempFile::new_in(parent)?;
    let bytes = serde_json::to_vec_pretty(data)?;
    tmp.write_all(&bytes)?;
    tmp.write_all(b"\n")?;
    tmp.persist(path)
        .with_context(|| format!("writing {}", path.display()))?;
    Ok(())
}
```

With this Rust app added to my `tools/astro-related` directory, I can add a recommendation building step to my NPM scripts:

```json
  "scripts": {
    "dev": "astro dev",
    "start": "astro dev",
    "recommendations": "cargo run --release --locked --manifest-path tools/astro-related/Cargo.toml -- --input src/content/blog --output src/data/recommendations.json --cache-dir tools/astro-related/.related-cache",
    "build": "npm run recommendations && astro check && astro build && node scripts/rewrite-base.mjs",
    "preview": "astro preview",
    "test:consent": "node --test tests/consent.test.mjs",
    "astro": "astro"
  },
```

The `recommendations` script runs the cargo release that will build the model and the recommendations. It is using Cargo, so I can run this locally and on the build server running Linux.

Running the recommendations step will create a JSON file with output that looks like the following:

```json
  "5-days-until-jacksonville-code-camp-2012": [
    {
      "slug": "jax-code-camp-sessions-times-have-been-posted",
      "similarity": 0.78077704
    },
    {
      "slug": "jax-code-camp-2009-coming-this-august",
      "similarity": 0.76276994
    },
    {
      "slug": "jacksonville-code-camp-sessions-updated",
      "similarity": 0.75164205
    }
  ],
  "8-1-2-ways-to-loop-through-an-array-in-java-script": [
    {
      "slug": "crockford-constructors",
      "similarity": 0.3482823
    },
    {
      "slug": "promises-are-interchangeable-with-async-await",
      "similarity": 0.3375986
    },
    {
      "slug": "crockford-objects-in-java-script",
      "similarity": 0.33335033
    }
  ],
```

The recommendations will include three posts that have a similar cosine similarity to the parent post in the key portion of the JSON.

I also added a recommended blog posts component to my blog slug page that shows each post with three cards at the bottom of the page with similar content. I added the following Astro component to render these recommendations.

```javascript
---
import { Image } from 'astro:assets';
import { getCollection } from 'astro:content';
import recommendations from '../data/recommendations.json';
import { getBlogPath, getBlogSlug } from '../utils/blog';

interface Props { slug: string }
type Match = { slug: string; similarity: number };

const { slug } = Astro.props;
const bySlug: Record<string, Match[]> = recommendations;
const posts = await getCollection('blog');
const lookup = new Map(posts.map(post => [getBlogSlug(post.id), post] as const));
const related = (bySlug[slug] ?? []).flatMap(match => {
  const post = lookup.get(match.slug);
  return post ? [post] : [];
}).slice(0, 3);
---

{related.length > 0 && (
  <aside aria-label="Related posts">
    <h3>Related posts</h3>
    <div class="related-post-grid">
      {related.map(post => (
        <a class="related-post-card" href={getBlogPath(post.id)}>
          <div class="related-post-image">
            {post.data.cover_image
              ? <Image
                  src={post.data.cover_image}
                  alt=""
                  width={720}
                  height={405}
                  class="related-post-image-content"
                />
              : <img
                  src="/images/blogheadergraphic-3x.jpg"
                  alt=""
                  width="720"
                  height="405"
                  class="related-post-image-content"
                />}
          </div>
          <div class="related-post-content">
            <h4>{post.data.title}</h4>
          </div>
        </a>
      ))}
    </div>
  </aside>
)}

<style>
  aside {
    margin-top: 2.5rem;
  }

  .related-post-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 1.25rem;
  }

  .related-post-card {
    display: block;
    overflow: hidden;
    border: 1px solid #d1d5db;
    border-radius: 0.5rem;
    background: #ffffff;
    color: inherit;
    text-decoration: none;
    transition: border-color 150ms ease, box-shadow 150ms ease, transform 150ms ease;
  }

  .related-post-card:hover {
    border-color: #9ca3af;
    box-shadow: 0 8px 20px rgb(15 23 42 / 12%);
    transform: translateY(-2px);
  }

  .related-post-card:focus-visible {
    outline: 3px solid #2563eb;
    outline-offset: 3px;
  }

  .related-post-image {
    aspect-ratio: 16 / 9;
    overflow: hidden;
    background: #e5e7eb;
  }

  .related-post-image-content {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .related-post-content {
    padding: 1rem;
  }

  .related-post-content h4 {
    margin: 0;
    font-size: 1.125rem;
    line-height: 1.4;
  }

  @media (max-width: 767px) {
    .related-post-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
```

After adding this component, all I had to do was add the `RelatedPosts` component to my `[...slug].astro` page.

```javascript
---
import { type CollectionEntry, getCollection, render } from 'astro:content';
import BlogPost from '../../layouts/BlogPost.astro';
import { getBlogSlug } from '../../utils/blog';
import RelatedPosts from '../../components/RelatedPosts.astro';

export async function getStaticPaths() {
	const posts = await getCollection('blog');
	return posts.map((post) => {
		const contentUrl = getBlogSlug(post.id);
		return ({
			params: { slug: contentUrl },
			props: post,
		})
	});
}
type Props = CollectionEntry<'blog'>;

const post = Astro.props as Props;
const { Content } = await render(post);
---

<BlogPost {...post.data}>
    <Content />
    <RelatedPosts slug={getBlogSlug(post.id)} />
</BlogPost>
```

## Summary

By leveraging open source and open weight NLP models to your applications, you can add a lot of useful functionality. Most AI and ML models do not require a lot of raw computing power.

The `all-MiniLM-L6-v2` sentence transformer is an example of one of these models. Models like these can be trained and run on commodity hardware with standard CPUs. 

The content feeds that we see on sites like Linkedin and Netflix now all combine transformers in their recommendation systems.