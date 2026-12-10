---
title: "Understanding Rust's Packages, Modules and Crates"
tags: ["Node.js"]
description: "Understanding Rust's Packages, Modules and Crates"
category:
date: 2026-12-04
cover_image: "./understanding-rust-s-packages-modules-and-crates.png"
---

I have been writing a series of posts on the Rust programming language as part of a Rust study group I am involved in [here in Jacksonville](https://meetup.com/jaxnode-UG).

Almost every programming language has different ways to divide code up into packages, modules and libraries. Rust divides their code up into modules and crates.

One of the nice parts of the Rust eco-system is Cargo, which is Rust's packaging manager. It not only allows you to not create new rust projects, but it also manages dependencies that you use in your projects.

Packages, Modules and Crates can be defined as the following:

* Packages are a cargo feature for configuring, managing, testing and sharing crates
* Crates are a tree of modules that are organized into either a library or and executable
* Modules allow you to organize your rust code into paths with a scope and privacy

## Packages

Packages are defined by `Cargo.toml` file. This file contains meta information about your crate like the name and version. You can also supply dependencies that are managed by Cargo when you build, run and test your crates.

## Crates

When defining a new crate with Cargo, you can create either an executable or a library. Executables will have a file in the `src` folder called `main.rs` and libraries will have a file in the `src` folder called `lib.rs`.

## Modules

Crates can have one or many modules. Modules expose functionality and data structures from your Rust code. The `mod` keyword can be used to define a file as a module, or you can define a module inline in the current file.

All modules are private, meaning that the code can be accessed internally, but if you want to expose functions or other data structures from your module, they will need to be marked with the `pub` keyword. The `pub` keyword tells the Rust compiler to make the module or function accessible to outside Rust code.

Modules can also contain other modules giving them a hierarchy or tree structure. Take the following example:

```rust
mod e_commerce {
    pub mod orders {
        pub fn place_order(sku: &str, quantity: u32) {
            println!("Placing order for {} of SKU {}", quantity, sku);
        }
    }    
}
```

This `e_commerce` module contains an `orders` module which contains a `place_order` functions. This can be referenced in our rust application or library using the following `use` syntax.

```rust
// Absolute path
use crate::e_commerce::orders;

// relative path
use e_commerce::orders;

fn main() {
    orders::place_order(sku: "ABC123", quantity: 2);
}
```

If you want to make a rust file a module, you can do this by declaring the name of the file in the parent rust file. As an example if you have Cargo package with two source (`src`) files, `main.rs`, `e_commerce.rs`, in your `main.rs` file you can add a `mod e_commerce;`, and that will tell the rust compiler to include that module.

```shell
my_program
├── Cargo.lock
├── Cargo.toml
└── src
    ├── e_commerce.rs
    ├── main.rs
    └── e_commerce
        └── orders.rs
```

To declare the sub-module `orders`, you have a file named `e_commerce.rs` for your e_commerce module that declares `pub mod orders;` in that file.

## Dependencies

You can import modules from `crates.io`, which is the online package manager for the Rust ecosystem. The `Cargo.toml` file has a `[dependencies]` section where you can specify which crate.io modules you want to import. You can also include local packages in the toml file.

To add a crate using the command line, you can use the following terminal command:

```shell
$ cargo add <name_of_your_dependency>
```

If you want to import the `regex` dependency, you can do this with the following command:

```shell
$ cargo add regex
```

This will add that dependency in your `Cargo.toml` file as well as include the binary for that crate. Then to use the crate in your code, you can import it using the `use` command.

```rust
use regex::Regex;

fn main() {
    let re = Regex::new(r"^\d{4}-\d{2}-\d{2}$").unwrap();
    println!("Did your date match? {}", re.is_match("2018-01-05"));
}
```

You can also import specific structs and types from a crate by using the curly braces with the `use` statement.

```rust
use crate::reporting::orders::{Order, Report}; 
```

The previous example would just import the `Order` amd `Report` structs from the `orders` module.

You can also use a glob (*) to import everything from a specific module.

```rust
use crate::reporting::orders::*;
```

## Conclusion

Rust has a very expressive and flexible module system. While rust does not use traditional namespaces like languages like Java, C++ or C#, you can effectively structure you code using Rusts module declarations and paths.