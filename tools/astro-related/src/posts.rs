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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn supports_yaml_and_ignores_code_images_and_mdx_imports() -> Result<()> {
        let md = "\u{feff}---\r\ntitle: 'Rust: paths'\r\ndescription: >\r\n  File paths\r\n  in Rust\r\n---\r\nimport Demo from './Demo.astro';\n\nRead [paths](https://example.org) with ";
        let md = format!("{md}`Path`.\n\n![alt](photo.png)\n\n~~~rs\npanic!()\n~~~\n\nDone.");
        let (id, text) = parse(Path::new("2026/Paths.in-Rust!.mdx"), &md)?.unwrap();
        assert_eq!(id, "pathsin-rust");
        assert!(text.contains("File paths in Rust Read paths with Path"));
        assert!(text.ends_with("Done."));
        for excluded in ["Demo", "example.org", "alt", "photo", "panic"] {
            assert!(!text.contains(excluded));
        }
        Ok(())
    }

    #[test]
    fn follows_site_slug_rules() -> Result<()> {
        let md = "---\ntitle: My post\n---\nHello";
        assert_eq!(
            parse(Path::new("Foo Bar/index.md"), md)?.unwrap().0,
            "foo-bar"
        );
        let custom = "---\ntitle: My post\nslug: section/custom\n---\n";
        assert_eq!(parse(Path::new("x.markdown"), custom)?.unwrap().0, "custom");
        assert!(parse(Path::new("draft.md"), "---\ndraft: true\n---")?.is_none());
        assert!(parse(Path::new("bad.md"), "---\ntitle: Bad").is_err());
        Ok(())
    }

    #[test]
    fn rejects_colliding_routes() -> Result<()> {
        let root = tempfile::tempdir()?;
        for name in ["Post.md", "post.markdown"] {
            fs::write(root.path().join(name), "---\ntitle: Post\n---\n")?;
        }
        assert!(
            read(root.path())
                .unwrap_err()
                .to_string()
                .contains("duplicate")
        );
        Ok(())
    }
}
