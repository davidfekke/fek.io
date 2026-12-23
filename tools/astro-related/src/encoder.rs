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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pooling_ignores_padding_and_returns_unit_vectors() -> Result<()> {
        let hidden = Tensor::new(&[[[6f32, 0.], [0., 8.], [900., 900.]]], &Device::Cpu)?;
        let mask = Tensor::new(&[[1u32, 1, 0]], &Device::Cpu)?;
        let v = pool_and_normalize(&hidden, &mask)?.to_vec2::<f32>()?;
        assert!((v[0][0] - 0.6).abs() < 1e-6);
        assert!((v[0][1] - 0.8).abs() < 1e-6);
        Ok(())
    }

    #[test]
    #[ignore = "requires MiniLM weights or a network connection"]
    fn model_handles_padding_and_finds_related_text() -> Result<()> {
        let local = std::env::var_os("MINILM_DIR").map(std::path::PathBuf::from);
        let model = Encoder::load(local.as_deref())?;
        let a = "Borrowing and ownership in Rust";
        let batch = model.embed(&[
            a,
            "The Rust compiler checks the lifetime of borrowed values.",
            "Flying a small airplane over the Atlantic Ocean.",
        ])?;
        let solo = model.embed(&[a])?;
        assert!(crate::dot(&batch[0], &solo[0]) > 0.9999);
        assert!(crate::dot(&batch[0], &batch[1]) > crate::dot(&batch[0], &batch[2]));
        Ok(())
    }
}
