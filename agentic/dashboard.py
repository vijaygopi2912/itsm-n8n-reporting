"""Draw the ITSM dashboard image."""
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt


def draw(df, out):
    df = df.copy()
    df["Caller_Location"] = df["Caller_Location"].replace({"Bangalore": "Bengaluru", "": "(blank)"})
    df["Category"] = df["Category"].replace({"": "(blank)"})
    BG,FG,MUT,BLUE="#f7f7f5","#1f2328","#5b6270","#2f6fd6"
    PAL=["#2f6fd6","#e8833a","#2f9e5a","#c99212","#8a5cd6","#d04545"]
    fig=plt.figure(figsize=(16,9),facecolor=BG)
    gs=fig.add_gridspec(3,12,hspace=0.6,wspace=3.2,left=0.09,right=0.97,top=0.88,bottom=0.06,height_ratios=[0.55,1.4,1.4])
    fig.text(0.02,0.945,"ITSM Incident Dashboard",fontsize=24,fontweight="bold",color=FG)
    fig.text(0.02,0.912,f"{len(df)} incidents · cleaned and checked by the agentic workflow",fontsize=12,color=MUT)
    def card(i,label,val,col):
        ax=fig.add_subplot(gs[0,i*3:(i+1)*3]);ax.set_facecolor("white");ax.set_xticks([]);ax.set_yticks([])
        for s in ax.spines.values(): s.set_color("#d5d8de")
        ax.text(0.5,0.58,f"{val}",ha="center",va="center",fontsize=30,fontweight="bold",color=col,transform=ax.transAxes)
        ax.text(0.5,0.15,label,ha="center",va="center",fontsize=12,color=MUT,transform=ax.transAxes)
    openn=df["Status"].isin(["Open","In Progress"]).sum()
    card(0,"Total incidents",len(df),BLUE);card(1,"Open / In progress",openn,"#e8833a")
    card(2,"P1 critical",(df["Priority"]=="P1").sum(),"#d04545");card(3,"Unassigned",(df["Assignee"]=="Unassigned").sum(),"#c99212")
    def panel(r,c0,c1,title):
        ax=fig.add_subplot(gs[r,c0:c1]);ax.set_facecolor("white");ax.set_title(title,loc="left",fontsize=13,fontweight="bold",color=FG,pad=8)
        for s in ["top","right"]: ax.spines[s].set_visible(False)
        for s in ["left","bottom"]: ax.spines[s].set_color("#d5d8de")
        ax.tick_params(colors=MUT,labelsize=10);return ax
    def hbar(ax,series,color):
        s=series.value_counts().head(8).sort_values();b=ax.barh(s.index,s.values,color=color)
        ax.bar_label(b,padding=3,fontsize=10,color=FG);ax.set_xlim(0,s.max()*1.15)
    hbar(panel(1,0,5,"Incidents by category"),df["Category"],BLUE)
    ax=fig.add_subplot(gs[1,5:8]);ax.set_title("Priority mix",loc="left",fontsize=13,fontweight="bold",color=FG,pad=8)
    p=df["Priority"].value_counts().reindex(["P1","P2","P3","P4"]).fillna(0).astype(int);p=p[p>0]
    ax.pie(p.values,labels=[f"{k} ({v})" for k,v in p.items()],colors=[{"P1":"#d04545","P2":"#e8833a","P3":"#c99212","P4":"#2f9e5a"}[k] for k in p.index],wedgeprops=dict(width=0.42,edgecolor="white"),textprops=dict(fontsize=10,color=FG),startangle=90)
    ax=panel(1,8,12,"Status");s=df["Status"].value_counts();b=ax.bar(s.index,s.values,color=PAL[:len(s)]);ax.bar_label(b,padding=3,fontsize=10,color=FG);ax.set_ylim(0,s.max()*1.15)
    hbar(panel(2,0,5,"Workload by assignee"),df["Assignee"],"#2f9e5a")
    hbar(panel(2,5,8,"By caller location"),df["Caller_Location"],"#8a5cd6")
    hbar(panel(2,8,12,"By assignment group"),df["Assignment_Group"],"#e8833a")
    fig.savefig(out,dpi=130,facecolor=BG)
    plt.close(fig)
