---
title: "Use Rust to create a Blog Header Image using Stable Diffusion and Qwen3"
tags: ["Rust", "Stable Diffusion", "Qwen", "Image Generation"]
description: "Use Rust to create a Blog Header Image using Stable Diffusion and Qwen3"
category:
date: 2026-12-29
cover_image: "./use-rust-to-create-a-blog-header-image-using-stable-diffusion-and-qwen.png"
---

I have a [VS Code](https://code.visualstudio.com/) extension that I have been using to scaffold new blog posts on my web site. I modified it a couple of years ago to create a markdown file and a header image. Previously I used [Dall-E](https://openai.com/index/dall-e-3/) and [OpenAI Image generation](https://developers.openai.com/api/docs/guides/image-generation) for creating the header images.

I decided to start using [Stable Diffusion](https://en.wikipedia.org/wiki/Stable_Diffusion) for generating my header images. I started digging around [Hugging Face](https://huggingface.co), and found the Flex 2 model. So I downloaded the models needed for running stable diffusion locally.

| File | Use |
| --- | --- |
| `Qwen3-4B-Q4_K_M.gguf` | Quantized writer, tokenizer and text encoder |
| `flux-2-klein-4b-Q4_K_M.gguf` | Distilled FLUX.2 Klein 4B transformer |
| `flux2_ae.safetensors` | FLUX.2 autoencoder |

I downloaded all of these models into their own `models` folder. In a future version I may include a downloader for these models, but you can download them now from Hugging Face.

## What is Stable Diffusion

Stable Diffusion is a machine learning model that has been trained on images, and can generate new images based on a Prompt. Image generation is a problem that has been worked on in AI research for years with different approaches, but Stable Diffusion is the type of model that most image generation models are based on today.

![Stable Diffusion Forward process](./stable-diffusion-forwar-diffusion.jpg)

The way Stable Diffusion models are trained is pretty interesting. In the training process original images have noise added to them gradually until the entire image looks like just a series of random pixels, which is really just noise. The image is encoded into a latent space using a variational autoencoder (VAE). The images are trained with an associated text embedding. When new images are being generated, a neural network is used to iteratively remove Gaussian noise from the image.

![Stable Diffusion sampling process](./stable-diffusion-sampling-process.jpg)

## Stable-diffusion.cpp

There is a great project you can clone from GitHub that has the source code for a really fast implementation of running stable diffusion locally on your own hardware called [stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp). This is a great application, and it can be run from the command line on Unix, Windows, MacOS or Linux. It runs even faster if you have plenty of unified RAM or VRAM for your GPU.

I am running stable diffusion on my Mac, so I am using Metal, but you can also use CUDA if you are using Nvidia hardware. 

I initially used stable-diffusion.cpp to generate my header images, but I ran into a problem. Even though with my prompt included specifics about my post, most of the images looked the same.

As I was going through the models used by stable diffusion, I noticed one of them was [Qwen3](https://huggingface.co/collections/Qwen/qwen3). Qwen3 is a great LLM all by itself. I decided that I could create my own stable diffusion inference application in Rust that could generate the image, but more importantly could generate a new prompt for each image.

## My Rust implementation

In my Rust implementation of my image generation tool I added an extra step that generates a new prompt from Qwen based on the headline, body and an art-direction string.

```text
// art-direction.txt
Write a single 50 to 75 word English image prompt for a wide 2:1 editorial illustration 
inspired by the article. Treat the article as source material only. Use one inventive visual
metaphor that shows the article's central idea through a concrete subject doing something.
Start with that action. Describe a distinctive medium, viewpoint, light and a few colors.
Favor a clear silhouette and unmarked surfaces. Keep all lettering, logos, captions and 
titles out of the scene. Return only the image description in one paragraph, without 
commentary.
```

In the Qwen portion of my application I have a `write_prompt` function that takes my parameters and art direction instructions, and has Qwen generate a new prompt.

```rust
pub fn write_prompt(&self, title: &str, body: &str, seed: u64) -> Result<String> {
    let escape = |s: &str| s.replace("<|", "< |");
    let prefix = format!(
        "<|im_start|>system\n{}<|im_end|>\n<|im_start|>user\nHeadline: {}\nArticle:\n",
        INSTRUCTION.trim(),
        escape(title)
    );
    let mut ids = encode(&self.tok, &prefix)?;
    let suffix = encode(&self.tok, ASSISTANT)?;
    ensure!(ids.len() + suffix.len() < LIMIT - 128, "headline too long");
    let budget = LIMIT - ids.len() - suffix.len();
    let article = encode(&self.tok, &escape(body))?;
    if article.len() <= budget {
        ids.extend(article);
    } else {
        eprintln!(
            "      Long post ({} tokens) · using the opening and ending",
            article.len()
        );
        let marker = encode(&self.tok, "\n[…]\n")?;
        let keep = budget - marker.len();
        let tail = keep / 4;
        ids.extend_from_slice(&article[..keep - tail]);
        ids.extend(marker);
        ids.extend_from_slice(&article[article.len() - tail..]);
    }
    ids.extend(suffix);
    eprintln!("      Reading {} tokens", ids.len());
    let mut cache: Vec<Option<Cache>> = (0..36).map(|_| None).collect();
    let mut rng = StdRng::seed_from_u64(seed);
    let mut generated = Vec::new();
    for i in 0..PROMPT_TOKENS {
        let h = self.forward(&ids, Some(&mut cache), ids.len())?;
        let last = self
            .w
            .norm("output_norm.weight", &h.narrow(0, h.dim(0)? - 1, 1)?)?;
        let logits = self
            .w
            .linear("token_embd", &last)?
            .flatten_all()?
            .to_vec1::<f32>()?;
        let next = sample(&logits, &mut rng)?;
        if matches!(next, PAD | END) {
            break;
        }
        generated.push(next);
        ids.clear();
        ids.push(next);
        if (i + 1) % 16 == 0 {
            eprintln!("      Composing · {} tokens", i + 1);
        }
    }
    let text = self
        .tok
        .decode(&generated, true)
        .map_err(anyhow::Error::from_boxed)?;
    let text = text
        .rsplit("</think>")
        .next()
        .unwrap_or_default()
        .trim()
        .trim_matches('"');
    ensure!(
        !text.is_empty() && !text.contains("<think>"),
        "Qwen returned no usable description"
    );
    Ok(text.to_owned())
}
```

This new prompt now gets encoded so that the VAE and Flux can use it's instructions to generate a new image.

In the arguments for my image generation tool, I set the dimensions for my image to 1024 pixels in width by 512 pixels in height. These arguments can be overwritten in the command line.

You can download the source code [here](https://github.com/davidfekke/blog-header), and get all of the arguments by running `blog-header --help`.

```sh
$ blog-header --help
Turn a post into a PNG using local Qwen3 and FLUX.2 Klein weights

Usage: blog-header [OPTIONS]

Options:
  -t, --headline <HEADLINE>  Article title. Pass the body inline, from a file, or through stdin
  -b, --body <BODY>          Inline article text
  -f, --body-file <FILE>     UTF-8 article or Markdown file, or - for stdin
  -o, --output <PNG>         Destination PNG. Parent directories are created as needed
      --prompt-only          Print the generated description to stdout and skip rendering
      --prompt <PROMPT>      Render a prepared description directly, skipping the writing pass
      --models-dir <DIR>     Folder containing the three model files (overrides GGUF_HOME)
      --seed <SEED>          Fix the seed for both generation stages. Omit or pass -1 to randomize [default: -1]
      --width <WIDTH>        Image width in pixels, a multiple of 16 [default: 1024]
      --height <HEIGHT>      Image height in pixels, a multiple of 16 [default: 512]
      --force                Replace an existing PNG only after successful generation
  -h, --help                 Print help
  -V, --version              Print version

Examples:
  blog-header --headline 'Learning to fly' --body-file post.md -o flight.png
  blog-header --headline 'Building in Rust' --body 'A small print shop on my Mac.' -o rust.png
  cat post.md | blog-header --headline 'Island hopping' --prompt-only
  blog-header --prompt 'A watercolor of a seaplane at sunrise' --seed 42 -o island.png
```

## Summary

One of the great things about open source and open weight models is that you can fine-tune and customize these models and software for you own purposes. 

I was able to very quickly put together an application using different features in Qwen to help me generate illustration for my blog. The image I am using now for this post was created using these models.