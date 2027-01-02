---
title: "Rattle vs Rust vs Blood"
tags: ["Node.js", "Rust", "blood", "rattle"]
description: "Rattle vs Rust vs Blood"
category:
date: 2027-01-01
cover_image: "./rattle-vs-rust-vs-blood.png"
---

If the headline to this post seems a bit clickbaity, it is because I wanted to draw your attention to language trends that I have been witnessing over the last couple of months, and weeks.

I have been learning and using [Rust](https://rust-lang.org/) over the last couple of months. As a matter of fact, I used it to create the [image generation tool](../../apps/blog-header) for the header image on this blog post. There has been a growing trend of apps being written in Rust or rewritten in Rust. The reasons for using Rust are that it is meant to be as performant as C/C++, but with memory safety built into the compiler.

Over the last couple of weeks two new languages have entered the software engineering landscape. Those languages are [Rattle](https://rattlelang.dev/) and [Blood](https://blood-lang.org/). Both Rattle and Blood are based on Rust, but with interesting differences. Why did these projects get started? Primarily for two reasons, they are trying to improve upon Rusts performance and add some feature specifically for agentic coding.

This year has seen a huge change in the way we write software. WIth the advent of tools like [Claude Code](https://claude.com/product/claude-code), [GitHub Copilot](https://github.com/features/copilot), OpenAI's [Codex](https://openai.com/codex/) and [OpenCode](https://opencode.ai/), more code is being written based on prompts and context than by actual humans. If this is the case, should we even bother learning new programming languages? I believe the answer is yes. There is a lot that we can learn by both of these two languages.

An important note right now is neither one of these new languages is ready for production. Rust on the other hand has been around for 20 years and is being used in production.

## Rattle

Rattle was created by [Anthropic](https://www.anthropic.com/), the same company that developed Claude and Claude Code. Claude Code at the time of this writing is probably the most popular agentic coding tool.

Right now Rattle can only run on x86-64 Linux. The standard library and the language are both incomplete. Rattle is still considered a research preview.

One of the key features of Rattle is that it has explicit contracts in the signature of it's functions. It does this by using an AnTT spec and a new keyword called `ensures`. Here is an example of a function that returns the max value of two unsigned integers:

```rattle
// max.rt
#[total]
pub fn max(x: u8, y: u8) -> u8
    ensures { result ≡ specs.larger x y }
{
    if
        x < y { y } 
    else
         { x }
}
```

Here us the AnTT specification for that function:

```antt
// max.antt
from Prim.Native.Nat use ℕ
from native.Bool use ltb
from std.Bool use cond
abbrev pub larger : ℕ → ℕ → ℕ
larger x y = cond (ltb x y) y x
```

Rattle also adds a `requires` keyword. This is used to do things like make sure the caller of the function does not exceed the size of a parameter. It allows you to add constraints on the function signature.

```rattle
// at.rt
#[total]
pub fn at(&self, index: usize
) -> &T
requires
 { index < length self.now }
ensures
 { specs.IsAt self.now index result.now }
{
unsafe
 { &*self.buffer.as_ptr().add(index) }
}
```

If we look at the example above, we can see that the `requires` is being used to prevent the caller from passing an index that is outside the bounds of the size of the vector. This is a very common bug in software today. When code tries to get the value from an array with three values from lets say a forth or fifth value, the program can panic or crash.

## Blood

Blood is another language based on Rust, but from a company called [Anomaly](https://anoma.ly). Anomaly is the company behind OpenCode and OpenCode Zen. You should checkout the promo video that Anomaly did about Blood.

<video controls width="700">
  <source src="https://github.com/user-attachments/assets/57507bdd-90f0-4909-9957-9301376fa681" type="video/mp4">
  Your browser does not support the video tag.
</video>

The main feature in Blood is speed and performance. I have not tested any of the benchmarks or claims, but Anomaly does claim that it uses less memory, compiles faster than Rust and produces smaller executables than Rust. Unlike Rattle, you can run Blood on the Mac and Windows as well as Linux.

It also compiles to Webassembly, so you can run blood code in the browser or Node.js. In fact the [home page](https://blood-lang.org/) for the blood language has all of it's examples running in Webassembly.

One of the things you notice about blood is the syntax seems simpler than Rust. One of the reasons why is that blood does not use lifetime generic syntax. The blood compiler figures out what the lifetimes are for parameters going into a function. Here is an example of a function that checks if one parameter is longer than the other:

```blood
// longer.blood
fn longer(x: str, y: str) -> view str {
    if x.len() >= y.len() { x } else { y }
}
```

In Rust you would have to pass a lifetime in the generics of the function so the Rust compiler knows that the lifetimes of the reference is the same for both parameters.

```rust
// longer.rs
fn longer<'a>(x: &'a str, y: &'a str) -> &'a str {
    if x.len() >= y.len() { x } else { y }
}
```

As you can see from that last example is that the Rust syntax has a lot of ceremony just to tell the compiler that both `x` and `y` should have the same lifetime as the other.

Another nice feature of blood is the `needs` and `provides` keywords. The `needs` keyword lets you specify a list of services that a function requires, such as file system or database. 
The `provides` keyword is used in tests so you can inject test services rather than use the actual live service. These are called `Typed Effects`. Here is an example of those keywords in practice:

```blood
// save_note.blood
fn save_note(path: str, body: [u8]) -> u64
    needs { std.sys.Fs, std.sys.Clock }
    fails { std.sys.IoError } {
    let ts = std.sys.Clock.now()
    std.sys.Fs.write_atomic(path, body)?
    ts
}

test "a failed save keeps the original note" {
    provide {
        std.sim.SimDisk, std.sys.SimFs,
        std.sys.Clock.Fixed
    } {
        std.sys.Fs.write("/note", b"first")?
        std.sim.Disk.faults(.{ eio_at: 2, space: 0 })
        let saved = try save_note("/note", b"second")
        assert saved is .Err
        assert std.sys.Fs.read_text("/note")? == "first"
    }
}
```

## Summary

It is still early for both Rattle and Blood. Neither language is ready for production yet. There are actually a lot of features missing before you could easily start using either language.

Here is the good news for Rust developers. Both of these new languages are based on Rust, so when and if these other languages are ready for production it will be easy to transition.

In the past it has taken nearly a decade for a programming language to become truly useful and ready for production. It took Swift nearly 10 years before it was widely used for iOS and Mac development. JavaScript was the one exception to this rule because it was developed in two weeks by Brendan Eich, and was quickly adopted by the web development community. 

We are living in a time of rapid development. I am not sure this rule about languages will hold true. I would not be surprised if Blood does not start being widely used once it is close to production ready.