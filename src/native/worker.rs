use std::{sync::mpsc, thread};

use anyhow::{Context, Result};
use futures_channel::oneshot;

type Job<S> = Box<dyn FnOnce(&mut S) + Send>;

pub struct Worker<S>(mpsc::Sender<Job<S>>);

impl<S> Clone for Worker<S> {
    fn clone(&self) -> Self {
        Self(self.0.clone())
    }
}

impl<S: 'static> Worker<S> {
    pub fn new(name: &str, init: impl FnOnce() -> S + Send + 'static) -> Result<Self> {
        let (sender, receiver) = mpsc::channel::<Job<S>>();
        thread::Builder::new().name(name.into()).spawn(move || {
            let mut state = init();
            for job in receiver {
                job(&mut state);
            }
        })?;
        Ok(Self(sender))
    }

    pub async fn run<T: Send + 'static>(
        &self,
        task: impl FnOnce(&mut S) -> Result<T> + Send + 'static,
    ) -> Result<T> {
        let (sender, receiver) = oneshot::channel();
        self.0
            .send(Box::new(move |state| {
                // A reloaded or closed window may no longer be listening.
                if !sender.is_canceled() {
                    let _ = sender.send(task(state));
                }
            }))
            .map_err(|_| anyhow::anyhow!("Der Hintergrundprozess ist beendet."))?;
        receiver
            .await
            .context("Die Hintergrundaufgabe wurde abgebrochen.")?
    }
}
