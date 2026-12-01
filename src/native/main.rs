mod app;
mod catalogs;
mod presets;
mod settings;
mod storage;
mod theme;
mod wallpapers;
mod window;
mod worker;

fn main() -> glib::ExitCode {
    window::run()
}
