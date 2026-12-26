import {fireEvent,render,screen,within} from "@testing-library/react";
import {expect,it,vi} from "vitest";
import {initial} from "./content";
import Story from "./story";

it("opens the two-minute pitch, compares stock and finds technical chapters",()=>{
  render(<Story book={initial} preview version={1} ttl={0} stats={null}/>);
  const navigation=within(screen.getByRole("navigation"));
  fireEvent.click(navigation.getByText("Pitch"));
  expect(navigation.queryByText("API reference")).toBeNull();
  expect(screen.getByText("5,500 m")).toBeInTheDocument();
  fireEvent.change(screen.getByRole("slider"),{target:{value:"6000"}});
  expect(screen.getByText("0 m")).toBeInTheDocument();
  fireEvent.click(navigation.getByText("Full guide"));
  fireEvent.change(navigation.getByRole("searchbox"),{target:{value:"OAuth"}});
  expect(navigation.getByRole("link",{name:"API reference"})).toHaveAttribute("href","#api");
});
it("closes a public view on revocation",async()=>{
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue({ok:false}));
  try{
    render(<Story book={initial} ttl={10000} version={1} stats={null}/>);
    fireEvent(window,new Event("pageshow"));
    expect(await screen.findByText("Not Available")).toBeInTheDocument();
    expect(screen.queryByRole("slider")).toBeNull();
  } finally {vi.unstubAllGlobals();}
});
