import { describe, expect, it } from "vitest";
import { readCoordinates } from "./coordinates.js";

const place = (latitude: number, longitude: number) => ({
  kind: "place",
  latitude,
  longitude,
});

describe("readCoordinates", () => {
  it("reads a Google Maps link with @lat,lng", () => {
    expect(
      readCoordinates("https://www.google.com/maps/@38.3452,-0.4810,17z"),
    ).toEqual(place(38.3452, -0.481));
  });

  it("reads a Google Maps link with q=lat,lng", () => {
    expect(
      readCoordinates("https://maps.google.com/?q=40.4168,-3.7038"),
    ).toEqual(place(40.4168, -3.7038));
    expect(
      readCoordinates("https://maps.google.com/?q=40.4168%2C-3.7038&z=10"),
    ).toEqual(place(40.4168, -3.7038));
  });

  it("reads a Google Maps link with query=lat,lng", () => {
    expect(
      readCoordinates(
        "https://www.google.com/maps/search/?api=1&query=40.4168%2C-3.7038",
      ),
    ).toEqual(place(40.4168, -3.7038));
  });

  it("prefers the pin of a Google Maps place over the view", () => {
    expect(
      readCoordinates(
        "https://www.google.com/maps/place/Prado/@40.41,-3.69,17z/data=!3m1!4b1!4m6!3d40.4138!4d-3.6921",
      ),
    ).toEqual(place(40.4138, -3.6921));
  });

  it("reads an OpenStreetMap link with mlat and mlon", () => {
    expect(
      readCoordinates(
        "https://www.openstreetmap.org/?mlat=51.5007&mlon=-0.1246#map=17/51.5/-0.12",
      ),
    ).toEqual(place(51.5007, -0.1246));
    expect(
      readCoordinates(
        "https://www.openstreetmap.org/?mlon=-0.1246&mlat=51.5007",
      ),
    ).toEqual(place(51.5007, -0.1246));
  });

  it("reads an OpenStreetMap link with #map=zoom/lat/lng", () => {
    expect(
      readCoordinates("https://www.openstreetmap.org/#map=12/48.8566/2.3522"),
    ).toEqual(place(48.8566, 2.3522));
  });

  it("reads a geo URI", () => {
    expect(readCoordinates("geo:40.4168,-3.7038")).toEqual(
      place(40.4168, -3.7038),
    );
    expect(readCoordinates("geo:40.4168,-3.7038?z=15")).toEqual(
      place(40.4168, -3.7038),
    );
  });

  it("reads plain decimal degrees with a comma or a space", () => {
    expect(readCoordinates("40.4168, -3.7038")).toEqual(
      place(40.4168, -3.7038),
    );
    expect(readCoordinates("  40.4168,-3.7038 ")).toEqual(
      place(40.4168, -3.7038),
    );
    expect(readCoordinates("40.4168 -3.7038")).toEqual(place(40.4168, -3.7038));
  });

  it("rejects values out of range", () => {
    expect(readCoordinates("91, 10")).toEqual({ kind: "nothing" });
    expect(readCoordinates("10, 181")).toEqual({ kind: "nothing" });
    expect(readCoordinates("https://www.google.com/maps/@38,-200,17z")).toEqual(
      {
        kind: "nothing",
      },
    );
  });

  it("does not read text that holds no place", () => {
    expect(readCoordinates("")).toEqual({ kind: "nothing" });
    expect(readCoordinates("Madrid")).toEqual({ kind: "nothing" });
    expect(readCoordinates("12")).toEqual({ kind: "nothing" });
  });

  it("names a short link, which cannot be read without the network", () => {
    expect(readCoordinates("https://maps.app.goo.gl/AbCdEf123")).toEqual({
      kind: "short link",
    });
    expect(readCoordinates("https://goo.gl/maps/AbCdEf123")).toEqual({
      kind: "short link",
    });
  });
});
