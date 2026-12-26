use std::{collections::BTreeMap, path::Path};

use anyhow::{Context, Result, ensure};
use serde::Serialize;

use crate::{encoder, posts::Post, write_bytes, write_json};

#[derive(Serialize)]
struct Document<'a> {
    slug: &'a str,
    #[serde(flatten)]
    post: &'a Post,
}

// Write both files in the same loop. The browser finds document i's vector at
// float offset i * 384, regardless of cache hits or filesystem traversal order.
pub fn export(
    dir: &Path,
    posts: &BTreeMap<String, Post>,
    vectors: &BTreeMap<&str, Vec<f32>>,
) -> Result<()> {
    let mut documents = Vec::with_capacity(posts.len());
    let mut bytes = Vec::with_capacity(posts.len() * encoder::DIM * 4);
    for (slug, post) in posts {
        let vector = vectors
            .get(slug.as_str())
            .with_context(|| format!("missing vector for {slug}"))?;
        ensure!(encoder::valid_vector(vector), "bad embedding for {slug}");
        documents.push(Document { slug, post });
        for value in vector {
            bytes.extend_from_slice(&value.to_le_bytes());
        }
    }
    write_bytes(&dir.join("embeddings.bin"), &bytes)?;
    write_json(&dir.join("documents.json"), &documents)?;
    eprintln!(
        "Exported {} documents and vectors to {}",
        documents.len(),
        dir.display()
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn rows_match_slugs_and_skip_drafts() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let root = tmp.path();
        for slug in ["z", "a"] {
            fs::write(
                root.join(format!("{slug}.md")),
                format!("---\ntitle: {slug}\n---\nHello\n~~~\nIOHIDManager\n~~~"),
            )?;
        }
        fs::write(root.join("draft.md"), "---\ndraft: true\n---\n")?;
        let posts = crate::posts::read(root)?;
        let mut first = vec![0f32; encoder::DIM];
        first[0] = 1.;
        let mut last = vec![0f32; encoder::DIM];
        last[1] = -1.;
        export(root, &posts, &BTreeMap::from([("z", last), ("a", first)]))?;
        let docs: serde_json::Value =
            serde_json::from_slice(&fs::read(root.join("documents.json"))?)?;
        assert_eq!(docs.as_array().unwrap().len(), 2);
        assert_eq!(docs[0]["slug"], "a");
        assert_eq!(docs[1]["slug"], "z");
        assert!(docs[0]["code"].as_str().unwrap().contains("IOHIDManager"));
        let bin = fs::read(root.join("embeddings.bin"))?;
        assert_eq!(bin.len(), 2 * encoder::DIM * 4);
        assert_eq!(&bin[..4], &1f32.to_le_bytes());
        let offset = (encoder::DIM + 1) * 4;
        assert_eq!(&bin[offset..offset + 4], &(-1f32).to_le_bytes());
        Ok(())
    }
}
