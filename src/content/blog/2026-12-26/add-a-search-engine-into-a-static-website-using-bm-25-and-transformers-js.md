---
title: "Add a search engine into a static website using BM25 and Transformers.js"
tags: ["Node.js"]
description: "Add a search engine into a static website using BM25 and Transformers.js"
category:
date: 2026-12-26
cover_image: "./add-a-search-engine-into-a-static-website-using-bm-25-and-transformers-js.png"
---

I recently [wrote](/blog/how-to-use-rust-with-bert-to-build-a-recommendation-system-for-your-website/) about how to add a recommendation system to your astro site using [Sentence-BERT](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) and [Rust](https://rust-lang.org/). While I was researching adding this recommendation system I started thinking about adding search to my blog using the same model. While I could have used the BERT based model for doing this, I was only indexing the first 256 tokens for my model. I wanted the search to be able to use the whole post fpr it's index.

Something else I wanted to be able to is have everything run statically off of the website without having to use the server. It is quite powerful the kinds of things you can run on just one webpage.

One of the great tools that Hugging Face has developed is the Transformers.js module. Transformers.js allows you to run ONNX models using web assembly in the browser. You can combine this feature with a web worker to have the same functionality that would normally require a separate web server.

ONNX is the Open Neural Network Exchange format. This can be used on Node.js servers, mobile devices and web pages to provide inference for AI and machine learning models that use neural networks. You can take models that are built with PyTorch and export them to the ONNX format so you can use them anywhere.

I decided to modify the Rust CLI I was using to create my Sentence-BERT fine tuned model, and export a new model using the ONNX format.

## Using BM25 for slow connections

Adding this BERT model to a search on a webpage requires that the browser download 38 MBs of my ONNX model. This can be a lot for people that are using slow networks, so I also decided to use [BM25](https://lucene.apache.org/core/9_12_2/core/org/apache/lucene/search/similarities/BM25Similarity.html) as backup, and combine the results. 

BM25 is a ranking algorithm used in information retrieval systems to determine document relevance. When the user selects the checkbox for `Semantic search`, the web worker will download the ONNX model in the background, and the search will combine the two results.

## Here are the changes I made to add the combined search to my web site

In my Rust CLI, I added an additional parameter for producing the search index:

```rust
let vectors = embeddings(&posts, &args)?;
if let Some(dir) = &args.search_dir {
    search::export(dir, &posts, &vectors)?;
}
let rankings = recommend(&vectors);
write_json(&args.output, &rankings)?;
```

I also added a `search` module to my Rust app to create the ONNX model and the JSON file that the BM25 search would use.

```rust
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
```

Here are the following two files that are created by the export:

| File | Contents |
| --- | --- |
| `documents.json` | Each post's slug, title, date, tags, prose and code. Only the build reads this file. |
| `embeddings.bin` | A headerless matrix of 384 little-endian float32 values per post. Each row has unit length. |

## Add the web worker

I added a JavaScript web worker file that would be used to actually handle and return the search results to the search front end. This file should go into the `public` folder if you are using astro and will be loaded in the browser when the user needs to be able to search.

```javascript
// A module worker keeps model initialization and inference off the UI thread.
// All files are served from this site, even on a project subpath.
import { env, pipeline } from './blog-search/transformers.min.js';

const root = new URL('./blog-search/', self.location.href);
env.allowLocalModels = true;
env.allowRemoteModels = false;
env.localModelPath = root.pathname;
env.useBrowserCache = false;
env.useWasmCache = false;
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.wasmPaths = {
  mjs: new URL('ort-wasm-simd-threaded.mjs', root).href,
  wasm: new URL('ort-wasm-simd-threaded.wasm', root).href,
};

let model;
let latest;
self.onmessage = async ({ data: { id, query } }) => {
  latest = id;
  try {
    model ??= pipeline('feature-extraction', 'minilm', { device: 'wasm', dtype: 'q8' });
    const embed = await model;
    if (latest !== id) return;
    const { data } = await embed(query, { pooling: 'mean', normalize: true });
    if (latest === id) self.postMessage({ id, vector: data });
  } catch (error) {
    console.warn('Semantic search unavailable', error);
    self.postMessage({ id, failed: true });
  }
};
```

One of the things this web workder does is load the WASM file you need to run the ONNX. This is part of the Transformers.js module from Hugging Face.